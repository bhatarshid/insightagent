import { describe, expect, it } from "vitest";
import { loadGeneratorConfig } from "../src/config.js";
import { generateDataset } from "../src/generators/index.js";
import { EXPECTED_COUNTS, ORDER_STATUS_COUNTS, type OrderStatus } from "../src/types.js";
import {
  applyBps,
  calculateLineTotalCents,
  calculateOrderTotalCents,
  centsToMoney,
  moneyToCents,
} from "../src/utils/money.js";
import { validateDataset } from "../src/validation/validateDataset.js";

const DEFAULT_OPTIONS = {
  seed: 20250101,
  currency: "USD",
  taxRateBps: 800,
};

describe("e-commerce seed data generator", () => {
  const dataset = generateDataset(DEFAULT_OPTIONS);
  const validation = validateDataset(dataset);

  it("passes full dataset validation with zero errors", () => {
    expect(validation.errors).toEqual([]);
    expect(validation.valid).toBe(true);
  });

  it("is deterministic for the same seed and differs for a different seed", () => {
    const datasetA = generateDataset(DEFAULT_OPTIONS);
    const datasetB = generateDataset(DEFAULT_OPTIONS);
    const datasetC = generateDataset({ ...DEFAULT_OPTIONS, seed: 999999 });

    expect(datasetA).toEqual(datasetB);
    expect(datasetA.customers[0]?.email).not.toEqual(datasetC.customers[0]?.email);
    expect(datasetA.orders[0]?.id).not.toEqual(datasetC.orders[0]?.id);
  });

  it("generates exact required record counts totaling 1,516", () => {
    expect(dataset.customers).toHaveLength(EXPECTED_COUNTS.customers);
    expect(dataset.categories).toHaveLength(EXPECTED_COUNTS.categories);
    expect(dataset.products).toHaveLength(EXPECTED_COUNTS.products);
    expect(dataset.orders).toHaveLength(EXPECTED_COUNTS.orders);
    expect(dataset.orderItems).toHaveLength(EXPECTED_COUNTS.orderItems);
    expect(dataset.payments).toHaveLength(EXPECTED_COUNTS.payments);
    expect(validation.summary.totalRecords).toBe(EXPECTED_COUNTS.total);
  });

  it("enforces exact customer order distribution with non-uniform repeat orders", () => {
    const ordersByCustomer = new Map<string, number>();
    for (const order of dataset.orders) {
      ordersByCustomer.set(order.customer_id, (ordersByCustomer.get(order.customer_id) ?? 0) + 1);
    }

    let zero = 0;
    let one = 0;
    const repeatCounts: number[] = [];

    for (const customer of dataset.customers) {
      const count = ordersByCustomer.get(customer.id) ?? 0;
      if (count === 0) zero++;
      else if (count === 1) one++;
      else repeatCounts.push(count);
    }

    expect(zero).toBe(EXPECTED_COUNTS.customersZeroOrders);
    expect(one).toBe(EXPECTED_COUNTS.customersOneOrder);
    expect(repeatCounts).toHaveLength(EXPECTED_COUNTS.customersMultipleOrders);
    expect(Math.min(...repeatCounts)).toBeGreaterThanOrEqual(2);

    // Repeat customers must not all have the same order count.
    const distinctRepeatCounts = new Set(repeatCounts);
    expect(distinctRepeatCounts.size).toBeGreaterThan(2);
  });

  it("generates 6 categories with 5 products each, varied statuses, and unpurchased products", () => {
    const countByCategory = new Map<string, number>();
    const statuses = new Set(dataset.products.map((p) => p.status));

    for (const product of dataset.products) {
      countByCategory.set(product.category_id, (countByCategory.get(product.category_id) ?? 0) + 1);
    }

    expect(dataset.categories).toHaveLength(6);
    for (const cat of dataset.categories) {
      expect(countByCategory.get(cat.id)).toBe(5);
    }
    expect(statuses.has("active")).toBe(true);
    expect(statuses.has("inactive")).toBe(true);
    expect(statuses.has("discontinued")).toBe(true);

    const purchasedProductIds = new Set(dataset.orderItems.map((i) => i.product_id));
    const neverPurchased = dataset.products.filter((p) => !purchasedProductIds.has(p.id));
    expect(neverPurchased.length).toBeGreaterThan(0);
  });

  it("enforces exact order status distribution and spans all 12 months of 2025", () => {
    const byStatus: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    const monthCounts = new Array<number>(12).fill(0);

    for (const order of dataset.orders) {
      byStatus[order.status]++;
      const d = new Date(order.ordered_at);
      expect(d.getUTCFullYear()).toBe(2025);
      monthCounts[d.getUTCMonth()] = (monthCounts[d.getUTCMonth()] ?? 0) + 1;

      if (order.status === "cancelled") {
        expect(order.delivered_at).toBeNull();
        expect(order.cancelled_at).not.toBeNull();
      }
      if (order.status === "delivered") {
        expect(order.delivered_at).not.toBeNull();
        expect(order.shipped_at).not.toBeNull();
        expect(order.confirmed_at).not.toBeNull();
        expect(Date.parse(order.confirmed_at!)).toBeGreaterThanOrEqual(Date.parse(order.ordered_at));
        expect(Date.parse(order.shipped_at!)).toBeGreaterThanOrEqual(Date.parse(order.confirmed_at!));
        expect(Date.parse(order.delivered_at!)).toBeGreaterThanOrEqual(Date.parse(order.shipped_at!));
      }
    }

    expect(byStatus).toEqual(ORDER_STATUS_COUNTS);
    for (const count of monthCounts) {
      expect(count).toBeGreaterThan(0);
    }
    // Verify meaningful monthly variation (December higher than January/February).
    expect(Math.max(...monthCounts) - Math.min(...monthCounts)).toBeGreaterThanOrEqual(10);
  });

  it("distributes 750 order items across all 300 orders with historical prices preserved", () => {
    const itemsPerOrder = new Map<string, number>();
    const productPriceMap = new Map(dataset.products.map((p) => [p.id, p.price]));
    let historicalPriceDifferences = 0;

    for (const item of dataset.orderItems) {
      itemsPerOrder.set(item.order_id, (itemsPerOrder.get(item.order_id) ?? 0) + 1);
      expect(item.quantity).toBeGreaterThan(0);

      const unitPriceCents = moneyToCents(item.unit_price);
      const discountCents = moneyToCents(item.discount_amount);
      const lineTotalCents = moneyToCents(item.line_total);
      expect(lineTotalCents).toBe(calculateLineTotalCents(item.quantity, unitPriceCents, discountCents));

      if (item.unit_price !== productPriceMap.get(item.product_id)) {
        historicalPriceDifferences++;
      }
    }

    expect(itemsPerOrder.size).toBe(EXPECTED_COUNTS.orders);
    for (const count of itemsPerOrder.values()) {
      expect(count).toBeGreaterThanOrEqual(1);
    }
    expect(historicalPriceDifferences).toBeGreaterThan(0);
  });

  it("enforces exact payment retry distribution and valid refund scenarios", () => {
    const attemptsByOrder = new Map<string, typeof dataset.payments>();
    for (const payment of dataset.payments) {
      const list = attemptsByOrder.get(payment.order_id) ?? [];
      list.push(payment);
      attemptsByOrder.set(payment.order_id, list);
    }

    let oneAttemptOrders = 0;
    let twoAttemptOrders = 0;
    for (const attempts of attemptsByOrder.values()) {
      attempts.sort((a, b) => a.attempt_number - b.attempt_number);
      expect(attempts.length).toBeGreaterThanOrEqual(1);
      expect(attempts.length).toBeLessThanOrEqual(2);
      if (attempts.length === 1) oneAttemptOrders++;
      if (attempts.length === 2) {
        twoAttemptOrders++;
        expect(attempts[0]!.status).toBe("failed");
        expect(Date.parse(attempts[1]!.attempted_at)).toBeGreaterThan(
          Date.parse(attempts[0]!.attempted_at),
        );
      }
    }

    expect(oneAttemptOrders).toBe(EXPECTED_COUNTS.ordersWithoutRetry);
    expect(twoAttemptOrders).toBe(EXPECTED_COUNTS.ordersWithRetry);

    const { paymentsWithNoRefund, paymentsWithPartialRefund, paymentsWithFullRefund } =
      validation.summary.paymentStats;
    expect(paymentsWithNoRefund).toBeGreaterThan(0);
    expect(paymentsWithPartialRefund).toBeGreaterThan(0);
    expect(paymentsWithFullRefund).toBeGreaterThan(0);

    for (const payment of dataset.payments) {
      const amount = moneyToCents(payment.amount);
      const refunded = moneyToCents(payment.refunded_amount);
      expect(refunded).toBeGreaterThanOrEqual(0);
      expect(refunded).toBeLessThanOrEqual(amount);
      if (payment.status !== "succeeded") {
        expect(refunded).toBe(0);
        expect(payment.succeeded_at).toBeNull();
      }
    }
  });

  it("maintains exact decimal-safe financial consistency and revenue rules", () => {
    const deliveredOrderIds = new Set(
      dataset.orders.filter((o) => o.status === "delivered").map((o) => o.id),
    );
    const activeCustomers = new Set(
      dataset.orders.filter((o) => o.status === "delivered").map((o) => o.customer_id),
    );

    const deliveredGrossCents = dataset.orders
      .filter((o) => o.status === "delivered")
      .reduce((sum, o) => sum + moneyToCents(o.total_amount), 0);

    const deliveredRefundsCents = dataset.payments
      .filter((p) => deliveredOrderIds.has(p.order_id) && p.status === "succeeded")
      .reduce((sum, p) => sum + moneyToCents(p.refunded_amount), 0);

    expect(validation.summary.financials.deliveredGrossTotal).toBe(centsToMoney(deliveredGrossCents));
    expect(validation.summary.financials.netRevenue).toBe(
      centsToMoney(deliveredGrossCents - deliveredRefundsCents),
    );
    expect(validation.summary.financials.activeCustomers).toBe(activeCustomers.size);
    // Not every purchasing customer (85) is necessarily active (must have >= 1 delivered order).
    expect(activeCustomers.size).toBeLessThanOrEqual(85);
    expect(activeCustomers.size).toBeGreaterThan(0);
  });

  it("computes decimal-safe integer-cent helpers accurately", () => {
    expect(centsToMoney(moneyToCents("10.05") + moneyToCents("20.10"))).toBe("30.15");
    expect(applyBps(10000, 800)).toBe(800);
    expect(applyBps(9999, 1000)).toBe(1000);
    expect(calculateOrderTotalCents(10000, 1500, 680, 799)).toBe(9979);
  });

  it("rejects protected schemas in configuration", () => {
    expect(() => loadGeneratorConfig(["--schema", "app"])).toThrow(/Refusing to target/);
    expect(() => loadGeneratorConfig(["--schema", "public"])).toThrow(/Refusing to target/);
    expect(() => loadGeneratorConfig(["--schema", "ecommerce; DROP TABLE users;"])).toThrow(
      /Invalid TARGET_SCHEMA/,
    );
  });
});
