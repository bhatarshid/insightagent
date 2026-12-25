import {
  EXPECTED_COUNTS,
  type OrderRecord,
  type PaymentMethod,
  type PaymentRecord,
} from "../types.js";
import {
  YEAR_END_MS,
  addHoursClamped,
  addMinutesClamped,
  msToIso,
} from "../utils/dates.js";
import { applyBps, centsToMoney, moneyToCents } from "../utils/money.js";
import type { SeededRandom } from "../utils/random.js";

const PAYMENT_METHOD_WEIGHTS: readonly { item: PaymentMethod; weight: number }[] = [
  { item: "card", weight: 46 },
  { item: "upi", weight: 28 },
  { item: "net_banking", weight: 14 },
  { item: "wallet", weight: 12 },
];

/**
 * Generates exactly 330 payment records for 300 orders:
 * - Every order has attempt 1 (300 records).
 * - Exactly 30 orders have attempt 2 after a failed attempt 1 (30 records).
 * - Delivered orders always have a succeeded payment.
 * - Includes no refund, partial refund, and full refund scenarios on succeeded payments.
 */
export function generatePayments(
  rng: SeededRandom,
  orders: readonly OrderRecord[],
): PaymentRecord[] {
  const deliveredOrders = rng.shuffle(orders.filter((o) => o.status === "delivered"));
  const shippedOrders = rng.shuffle(orders.filter((o) => o.status === "shipped"));
  const processingOrders = rng.shuffle(orders.filter((o) => o.status === "processing"));
  const confirmedOrders = rng.shuffle(orders.filter((o) => o.status === "confirmed"));
  const pendingOrders = rng.shuffle(orders.filter((o) => o.status === "pending"));
  const cancelledOrders = rng.shuffle(orders.filter((o) => o.status === "cancelled"));

  // Allocate exactly 30 orders that require a payment retry:
  // 22 delivered (fail -> succeed), 4 in-flight (fail -> succeed), 4 cancelled (fail -> fail).
  const retryOrderIds = new Set<string>();
  for (const o of deliveredOrders.slice(0, 22)) {
    retryOrderIds.add(o.id);
  }
  const inFlightPool = rng.shuffle([...shippedOrders, ...processingOrders, ...confirmedOrders]);
  for (const o of inFlightPool.slice(0, 4)) {
    retryOrderIds.add(o.id);
  }
  for (const o of cancelledOrders.slice(0, 4)) {
    retryOrderIds.add(o.id);
  }

  if (retryOrderIds.size !== EXPECTED_COUNTS.ordersWithRetry) {
    throw new Error(
      `Expected ${EXPECTED_COUNTS.ordersWithRetry} retry orders, selected ${retryOrderIds.size}.`,
    );
  }

  // Pick refund scenarios for delivered orders (no refund / partial refund / full refund).
  const partialRefundDeliveredIds = new Set(deliveredOrders.slice(0, 18).map((o) => o.id));
  const fullRefundDeliveredIds = new Set(deliveredOrders.slice(18, 28).map((o) => o.id));

  // Among non-retry cancelled orders (26), 10 were paid and subsequently fully refunded;
  // 16 failed on attempt 1.
  const refundedCancelledIds = new Set(cancelledOrders.slice(4, 14).map((o) => o.id));

  // Among pending orders (15), 12 are pending payment and 3 failed initial payment.
  const failedPendingIds = new Set(pendingOrders.slice(0, 3).map((o) => o.id));

  const payments: PaymentRecord[] = [];
  let txSeq = 0;
  const nextTxRef = (): string => {
    txSeq++;
    return `TXN-2025-${String(txSeq).padStart(5, "0")}`;
  };

  for (const order of orders) {
    const orderedAtMs = Date.parse(order.ordered_at);
    const upperBoundForPaymentMs =
      order.confirmed_at !== null
        ? Math.max(orderedAtMs + 60 * 1000, Date.parse(order.confirmed_at))
        : order.cancelled_at !== null
          ? Math.max(orderedAtMs + 60 * 1000, Date.parse(order.cancelled_at))
          : YEAR_END_MS;

    const amountCents = moneyToCents(order.total_amount);
    const hasRetry = retryOrderIds.has(order.id);
    const method1 = rng.weightedPick(PAYMENT_METHOD_WEIGHTS);

    if (hasRetry) {
      // Attempt 1: failed
      const attempt1Ms = addMinutesClamped(rng, orderedAtMs, 1, 10, upperBoundForPaymentMs);
      payments.push({
        id: rng.uuid(),
        order_id: order.id,
        transaction_reference: nextTxRef(),
        attempt_number: 1,
        payment_method: method1,
        status: "failed",
        amount: order.total_amount,
        refunded_amount: "0.00",
        attempted_at: msToIso(attempt1Ms),
        succeeded_at: null,
        created_at: msToIso(attempt1Ms),
        updated_at: msToIso(attempt1Ms),
      });

      // Attempt 2: occurs strictly after attempt 1
      const attempt2Ms = addMinutesClamped(rng, attempt1Ms, 5, 120, YEAR_END_MS);
      const method2 = rng.weightedPick(PAYMENT_METHOD_WEIGHTS);

      if (order.status === "cancelled") {
        payments.push({
          id: rng.uuid(),
          order_id: order.id,
          transaction_reference: nextTxRef(),
          attempt_number: 2,
          payment_method: method2,
          status: "failed",
          amount: order.total_amount,
          refunded_amount: "0.00",
          attempted_at: msToIso(attempt2Ms),
          succeeded_at: null,
          created_at: msToIso(attempt2Ms),
          updated_at: msToIso(attempt2Ms),
        });
      } else {
        const succeededAtMs = addMinutesClamped(rng, attempt2Ms, 1, 5, YEAR_END_MS);
        const refundCents = computeDeliveredRefundCents(
          rng,
          order.id,
          amountCents,
          partialRefundDeliveredIds,
          fullRefundDeliveredIds,
        );
        const updatedAtMs =
          refundCents > 0
            ? computeRefundUpdatedAtMs(rng, succeededAtMs, order.delivered_at)
            : succeededAtMs;

        payments.push({
          id: rng.uuid(),
          order_id: order.id,
          transaction_reference: nextTxRef(),
          attempt_number: 2,
          payment_method: method2,
          status: "succeeded",
          amount: order.total_amount,
          refunded_amount: centsToMoney(refundCents),
          attempted_at: msToIso(attempt2Ms),
          succeeded_at: msToIso(succeededAtMs),
          created_at: msToIso(attempt2Ms),
          updated_at: msToIso(updatedAtMs),
        });
      }
      continue;
    }

    // Single-attempt order
    const attempt1Ms = addMinutesClamped(rng, orderedAtMs, 1, 15, YEAR_END_MS);

    if (order.status === "pending") {
      const status = failedPendingIds.has(order.id) ? "failed" : "pending";
      payments.push({
        id: rng.uuid(),
        order_id: order.id,
        transaction_reference: nextTxRef(),
        attempt_number: 1,
        payment_method: method1,
        status,
        amount: order.total_amount,
        refunded_amount: "0.00",
        attempted_at: msToIso(attempt1Ms),
        succeeded_at: null,
        created_at: msToIso(attempt1Ms),
        updated_at: msToIso(attempt1Ms),
      });
    } else if (order.status === "cancelled") {
      if (refundedCancelledIds.has(order.id)) {
        const succeededAtMs = addMinutesClamped(rng, attempt1Ms, 1, 5, YEAR_END_MS);
        const updatedAtMs = computeRefundUpdatedAtMs(rng, succeededAtMs, order.cancelled_at);
        payments.push({
          id: rng.uuid(),
          order_id: order.id,
          transaction_reference: nextTxRef(),
          attempt_number: 1,
          payment_method: method1,
          status: "succeeded",
          amount: order.total_amount,
          refunded_amount: order.total_amount, // full refund
          attempted_at: msToIso(attempt1Ms),
          succeeded_at: msToIso(succeededAtMs),
          created_at: msToIso(attempt1Ms),
          updated_at: msToIso(updatedAtMs),
        });
      } else {
        payments.push({
          id: rng.uuid(),
          order_id: order.id,
          transaction_reference: nextTxRef(),
          attempt_number: 1,
          payment_method: method1,
          status: "failed",
          amount: order.total_amount,
          refunded_amount: "0.00",
          attempted_at: msToIso(attempt1Ms),
          succeeded_at: null,
          created_at: msToIso(attempt1Ms),
          updated_at: msToIso(attempt1Ms),
        });
      }
    } else {
      // delivered, shipped, processing, confirmed
      const succeededAtMs = addMinutesClamped(rng, attempt1Ms, 1, 5, YEAR_END_MS);
      const refundCents =
        order.status === "delivered"
          ? computeDeliveredRefundCents(
              rng,
              order.id,
              amountCents,
              partialRefundDeliveredIds,
              fullRefundDeliveredIds,
            )
          : 0;
      const updatedAtMs =
        refundCents > 0
          ? computeRefundUpdatedAtMs(rng, succeededAtMs, order.delivered_at)
          : succeededAtMs;

      payments.push({
        id: rng.uuid(),
        order_id: order.id,
        transaction_reference: nextTxRef(),
        attempt_number: 1,
        payment_method: method1,
        status: "succeeded",
        amount: order.total_amount,
        refunded_amount: centsToMoney(refundCents),
        attempted_at: msToIso(attempt1Ms),
        succeeded_at: msToIso(succeededAtMs),
        created_at: msToIso(attempt1Ms),
        updated_at: msToIso(updatedAtMs),
      });
    }
  }

  return payments;
}

function computeDeliveredRefundCents(
  rng: SeededRandom,
  orderId: string,
  amountCents: number,
  partialRefundIds: ReadonlySet<string>,
  fullRefundIds: ReadonlySet<string>,
): number {
  if (fullRefundIds.has(orderId)) {
    return amountCents;
  }
  if (partialRefundIds.has(orderId)) {
    // 15%–60% partial refund, strictly > 0 and < amountCents.
    const computed = applyBps(amountCents, rng.int(1500, 6000));
    return Math.min(amountCents - 1, Math.max(1, computed));
  }
  return 0;
}

/**
 * The schema does not include a separate refunded_at column; reflect the refund
 * event time on payments.updated_at while remaining strictly inside 2025.
 */
function computeRefundUpdatedAtMs(
  rng: SeededRandom,
  succeededAtMs: number,
  referenceIso: string | null,
): number {
  const referenceMs = referenceIso !== null ? Date.parse(referenceIso) : succeededAtMs;
  const baseMs = Math.max(succeededAtMs, referenceMs);
  return addHoursClamped(rng, baseMs, 2, 72, YEAR_END_MS);
}
