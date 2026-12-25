import {
  EXPECTED_COUNTS,
  type OrderItemRecord,
  type OrderRecord,
} from "../types.js";
import {
  applyBps,
  calculateLineTotalCents,
  calculateOrderTotalCents,
  centsToMoney,
  moneyToCents,
} from "../utils/money.js";
import type { SeededRandom } from "../utils/random.js";
import type { GeneratedProductWithMeta } from "./products.js";

const SHIPPING_OPTIONS_CENTS = [599, 799, 999, 1299] as const;
const FREE_SHIPPING_THRESHOLD_CENTS = 15000; // $150.00
const MAX_ITEMS_PER_ORDER = 5;

function distributeItemCounts(rng: SeededRandom, orderCount: number, totalItems: number): number[] {
  // Start with 1 item per order (guarantees every order has at least 1 item).
  const counts = new Array<number>(orderCount).fill(1);
  let remaining = totalItems - orderCount; // 750 - 300 = 450

  // Phase 1: push ~85% of orders to at least 2 items so 2–3 items is the dominant shape.
  const indices = rng.shuffle(Array.from({ length: orderCount }, (_, i) => i));
  const phase1Target = Math.min(remaining, Math.floor(orderCount * 0.85));
  for (let i = 0; i < phase1Target; i++) {
    counts[indices[i]!] = (counts[indices[i]!] ?? 1) + 1;
    remaining--;
  }

  // Phase 2: push ~50% of orders up to 3 items.
  const phase2Indices = rng.shuffle(indices.slice(0, phase1Target));
  const phase2Target = Math.min(remaining, Math.floor(orderCount * 0.5));
  for (let i = 0; i < phase2Target; i++) {
    counts[phase2Indices[i]!] = (counts[phase2Indices[i]!] ?? 2) + 1;
    remaining--;
  }

  // Phase 3: distribute any leftover items up to MAX_ITEMS_PER_ORDER.
  const eligible = indices.filter((idx) => (counts[idx] ?? 0) < MAX_ITEMS_PER_ORDER);
  while (remaining > 0) {
    const idx = rng.pick(eligible);
    if ((counts[idx] ?? 0) < MAX_ITEMS_PER_ORDER) {
      counts[idx] = (counts[idx] ?? 0) + 1;
      remaining--;
    }
  }

  return counts;
}

export function generateOrderItemsAndTotals(
  rng: SeededRandom,
  orders: OrderRecord[],
  products: readonly GeneratedProductWithMeta[],
  taxRateBps: number,
): OrderItemRecord[] {
  const purchasableWeighted = products
    .filter((p) => p.weight > 0)
    .map((p) => ({ item: p, weight: p.weight }));

  if (purchasableWeighted.length === 0) {
    throw new Error("At least one product must have a positive popularity weight.");
  }

  const itemCounts = distributeItemCounts(
    rng,
    orders.length,
    EXPECTED_COUNTS.orderItems,
  );

  const allItems: OrderItemRecord[] = [];

  for (let orderIdx = 0; orderIdx < orders.length; orderIdx++) {
    const order = orders[orderIdx]!;
    const itemCount = itemCounts[orderIdx]!;

    const usedProductIds = new Set<string>();
    let orderSubtotalCents = 0;
    let orderDiscountCents = 0;

    for (let k = 0; k < itemCount; k++) {
      // Pick distinct products within an order where possible.
      let picked = rng.weightedPick(purchasableWeighted);
      let attempts = 0;
      while (usedProductIds.has(picked.record.id) && attempts < 20) {
        picked = rng.weightedPick(purchasableWeighted);
        attempts++;
      }
      usedProductIds.add(picked.record.id);

      const currentPriceCents = moneyToCents(picked.record.price);
      // ~40% of historical line items use a slightly different historical price (±10%),
      // reinforcing that historical selling prices must be read from order_items.unit_price.
      const unitPriceCents = rng.chance(0.4)
        ? Math.max(100, currentPriceCents + applyBps(currentPriceCents, rng.int(100, 1000)) * (rng.chance(0.5) ? 1 : -1))
        : currentPriceCents;

      const quantity = rng.weightedPick([
        { item: 1, weight: 62 },
        { item: 2, weight: 25 },
        { item: 3, weight: 9 },
        { item: 4, weight: 4 },
      ]);

      const grossLineCents = quantity * unitPriceCents;
      // ~35% of order items receive a 5%-20% promotional discount.
      const discountCents = rng.chance(0.35)
        ? Math.min(grossLineCents, applyBps(grossLineCents, rng.int(500, 2000)))
        : 0;
      const lineTotalCents = calculateLineTotalCents(quantity, unitPriceCents, discountCents);

      allItems.push({
        id: rng.uuid(),
        order_id: order.id,
        product_id: picked.record.id,
        quantity,
        unit_price: centsToMoney(unitPriceCents),
        discount_amount: centsToMoney(discountCents),
        line_total: centsToMoney(lineTotalCents),
        created_at: order.ordered_at,
        updated_at: order.ordered_at,
      });

      orderSubtotalCents += grossLineCents;
      orderDiscountCents += discountCents;
    }

    const netMerchandiseCents = orderSubtotalCents - orderDiscountCents;
    const taxCents = applyBps(netMerchandiseCents, taxRateBps);
    const shippingCents =
      netMerchandiseCents >= FREE_SHIPPING_THRESHOLD_CENTS
        ? 0
        : rng.pick(SHIPPING_OPTIONS_CENTS);
    const totalCents = calculateOrderTotalCents(
      orderSubtotalCents,
      orderDiscountCents,
      taxCents,
      shippingCents,
    );

    order.subtotal = centsToMoney(orderSubtotalCents);
    order.discount_amount = centsToMoney(orderDiscountCents);
    order.tax_amount = centsToMoney(taxCents);
    order.shipping_amount = centsToMoney(shippingCents);
    order.total_amount = centsToMoney(totalCents);
  }

  return allItems;
}
