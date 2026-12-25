import {
  EXPECTED_COUNTS,
  ORDER_STATUS_COUNTS,
  type CustomerRecord,
  type OrderRecord,
  type OrderStatus,
} from "../types.js";
import {
  YEAR_END_MS,
  addHoursClamped,
  addMinutesClamped,
  msToIso,
  randomTimestampInMonth,
} from "../utils/dates.js";
import type { SeededRandom } from "../utils/random.js";

/**
 * Monthly order counts across 2025 showing realistic seasonal variation (sum = 300).
 */
const MONTHLY_ORDER_COUNTS: readonly number[] = [
  16, // Jan
  14, // Feb
  20, // Mar
  22, // Apr
  24, // May
  26, // Jun
  23, // Jul
  25, // Aug
  26, // Sep
  29, // Oct
  35, // Nov
  40, // Dec
];

function buildCustomerOrderAssignments(
  rng: SeededRandom,
  customers: readonly CustomerRecord[],
): string[] {
  const shuffled = rng.shuffle(customers);
  // First 15: zero orders
  // Next 25: exactly 1 order
  // Final 60: >= 2 orders (totaling 275 orders)
  const singleOrderCustomers = shuffled.slice(
    EXPECTED_COUNTS.customersZeroOrders,
    EXPECTED_COUNTS.customersZeroOrders + EXPECTED_COUNTS.customersOneOrder,
  );
  const repeatCustomers = shuffled.slice(
    EXPECTED_COUNTS.customersZeroOrders + EXPECTED_COUNTS.customersOneOrder,
  );

  if (
    singleOrderCustomers.length !== EXPECTED_COUNTS.customersOneOrder ||
    repeatCustomers.length !== EXPECTED_COUNTS.customersMultipleOrders
  ) {
    throw new Error("Unexpected customer slice lengths during order assignment.");
  }

  const countsByRepeatCustomer = new Array<number>(repeatCustomers.length).fill(2);
  let remainingOrders =
    EXPECTED_COUNTS.orders -
    EXPECTED_COUNTS.customersOneOrder -
    repeatCustomers.length * 2; // 300 - 25 - 120 = 155

  // Weighted random allocation so repeat customers have varied order counts (2 to ~10+).
  const weights = repeatCustomers.map((_, idx) => ({
    item: idx,
    weight: idx < 10 ? 5 : idx < 25 ? 3 : 1.5,
  }));

  while (remainingOrders > 0) {
    const pickedIdx = rng.weightedPick(weights);
    countsByRepeatCustomer[pickedIdx] = (countsByRepeatCustomer[pickedIdx] ?? 0) + 1;
    remainingOrders--;
  }

  const assignments: string[] = [];
  for (const customer of singleOrderCustomers) {
    assignments.push(customer.id);
  }
  for (let i = 0; i < repeatCustomers.length; i++) {
    const customer = repeatCustomers[i]!;
    const count = countsByRepeatCustomer[i]!;
    for (let k = 0; k < count; k++) {
      assignments.push(customer.id);
    }
  }

  return rng.shuffle(assignments);
}

function buildStatusPool(rng: SeededRandom): OrderStatus[] {
  const pool: OrderStatus[] = [];
  (Object.keys(ORDER_STATUS_COUNTS) as OrderStatus[]).forEach((status) => {
    const count = ORDER_STATUS_COUNTS[status];
    for (let i = 0; i < count; i++) {
      pool.push(status);
    }
  });
  return rng.shuffle(pool);
}

function buildMonthPool(rng: SeededRandom): number[] {
  const months: number[] = [];
  for (let m = 0; m < 12; m++) {
    const count = MONTHLY_ORDER_COUNTS[m]!;
    for (let i = 0; i < count; i++) {
      months.push(m);
    }
  }
  if (months.length !== EXPECTED_COUNTS.orders) {
    throw new Error(`MONTHLY_ORDER_COUNTS sums to ${months.length}, expected ${EXPECTED_COUNTS.orders}.`);
  }
  return rng.shuffle(months);
}

function maxOrderedAtMsForStatus(status: OrderStatus): number {
  const dayMs = 24 * 60 * 60 * 1000;
  switch (status) {
    case "delivered":
      // Leave >= 9 days so confirm/ship/deliver/payment/refund all stay within 2025.
      return YEAR_END_MS - 9 * dayMs;
    case "shipped":
      return YEAR_END_MS - 4 * dayMs;
    case "processing":
      return YEAR_END_MS - 2 * dayMs;
    case "confirmed":
      return YEAR_END_MS - 1 * dayMs;
    case "cancelled":
      return YEAR_END_MS - 2 * dayMs;
    case "pending":
      return YEAR_END_MS - 2 * 60 * 60 * 1000;
  }
}

/**
 * Generates 300 order shells with valid customer assignments, status distribution,
 * and chronologically valid lifecycle timestamps.
 * Monetary totals are populated once order items are generated.
 */
export function generateOrderShells(
  rng: SeededRandom,
  customers: readonly CustomerRecord[],
): OrderRecord[] {
  const customerAssignments = buildCustomerOrderAssignments(rng, customers);
  const statusPool = buildStatusPool(rng);
  const monthPool = buildMonthPool(rng);

  const shells: {
    customerId: string;
    status: OrderStatus;
    orderedAtMs: number;
    confirmedAtMs: number | null;
    shippedAtMs: number | null;
    deliveredAtMs: number | null;
    cancelledAtMs: number | null;
  }[] = [];

  for (let i = 0; i < EXPECTED_COUNTS.orders; i++) {
    const customerId = customerAssignments[i]!;
    const status = statusPool[i]!;
    const monthIndex = monthPool[i]!;
    const maxOrderedMs = maxOrderedAtMsForStatus(status);
    const orderedAtMs = randomTimestampInMonth(rng, monthIndex, maxOrderedMs);

    let confirmedAtMs: number | null = null;
    let shippedAtMs: number | null = null;
    let deliveredAtMs: number | null = null;
    let cancelledAtMs: number | null = null;

    switch (status) {
      case "pending":
        break;
      case "confirmed":
        confirmedAtMs = addMinutesClamped(rng, orderedAtMs, 15, 360);
        break;
      case "processing":
        confirmedAtMs = addMinutesClamped(rng, orderedAtMs, 15, 240);
        break;
      case "shipped":
        confirmedAtMs = addMinutesClamped(rng, orderedAtMs, 15, 240);
        shippedAtMs = addHoursClamped(rng, confirmedAtMs, 6, 48);
        break;
      case "delivered":
        confirmedAtMs = addMinutesClamped(rng, orderedAtMs, 15, 240);
        shippedAtMs = addHoursClamped(rng, confirmedAtMs, 6, 48);
        deliveredAtMs = addHoursClamped(rng, shippedAtMs, 24, 120);
        break;
      case "cancelled":
        if (rng.chance(0.4)) {
          confirmedAtMs = addMinutesClamped(rng, orderedAtMs, 15, 180);
          cancelledAtMs = addHoursClamped(rng, confirmedAtMs, 1, 24);
        } else {
          cancelledAtMs = addMinutesClamped(rng, orderedAtMs, 20, 720);
        }
        break;
    }

    shells.push({
      customerId,
      status,
      orderedAtMs,
      confirmedAtMs,
      shippedAtMs,
      deliveredAtMs,
      cancelledAtMs,
    });
  }

  // Sort chronologically so order_number sequence matches chronological order cleanly.
  shells.sort((a, b) => a.orderedAtMs - b.orderedAtMs);

  const orders: OrderRecord[] = shells.map((shell, idx) => {
    const latestMs =
      shell.deliveredAtMs ??
      shell.cancelledAtMs ??
      shell.shippedAtMs ??
      shell.confirmedAtMs ??
      shell.orderedAtMs;

    return {
      id: rng.uuid(),
      customer_id: shell.customerId,
      order_number: `ORD-2025-${String(idx + 1).padStart(5, "0")}`,
      status: shell.status,
      subtotal: "0.00",
      discount_amount: "0.00",
      tax_amount: "0.00",
      shipping_amount: "0.00",
      total_amount: "0.00",
      ordered_at: msToIso(shell.orderedAtMs),
      confirmed_at: shell.confirmedAtMs !== null ? msToIso(shell.confirmedAtMs) : null,
      shipped_at: shell.shippedAtMs !== null ? msToIso(shell.shippedAtMs) : null,
      delivered_at: shell.deliveredAtMs !== null ? msToIso(shell.deliveredAtMs) : null,
      cancelled_at: shell.cancelledAtMs !== null ? msToIso(shell.cancelledAtMs) : null,
      created_at: msToIso(shell.orderedAtMs),
      updated_at: msToIso(latestMs),
    };
  });

  return orders;
}

/**
 * Ensures every purchasing customer's created_at timestamp is before or equal
 * to their earliest order timestamp (still strictly within 2025).
 */
export function alignCustomerCreatedAtWithOrders(
  customers: CustomerRecord[],
  orders: readonly OrderRecord[],
): void {
  const earliestOrderByCustomer = new Map<string, number>();
  for (const order of orders) {
    const orderMs = Date.parse(order.ordered_at);
    const existing = earliestOrderByCustomer.get(order.customer_id);
    if (existing === undefined || orderMs < existing) {
      earliestOrderByCustomer.set(order.customer_id, orderMs);
    }
  }

  const jan1Ms = Date.UTC(2025, 0, 1, 0, 0, 0, 0);
  for (const customer of customers) {
    const earliestOrderMs = earliestOrderByCustomer.get(customer.id);
    if (earliestOrderMs === undefined) {
      continue;
    }
    const createdMs = Date.parse(customer.created_at);
    if (createdMs > earliestOrderMs) {
      // Shift customer creation before their earliest order (clamped to Jan 1, 2025).
      const adjustedMs = Math.max(jan1Ms, earliestOrderMs - 60 * 60 * 1000);
      customer.created_at = msToIso(adjustedMs);
      const updatedMs = Date.parse(customer.updated_at);
      if (updatedMs < adjustedMs) {
        customer.updated_at = msToIso(adjustedMs);
      }
    }
  }
}
