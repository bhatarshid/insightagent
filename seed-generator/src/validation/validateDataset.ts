import {
  EXPECTED_COUNTS,
  ORDER_STATUS_COUNTS,
  type DatasetSummary,
  type GeneratedDataset,
  type OrderStatus,
  type PaymentRecord,
  type ProductStatus,
  type ValidationResult,
} from "../types.js";
import { YEAR_END_MS, YEAR_START_MS } from "../utils/dates.js";
import {
  calculateLineTotalCents,
  calculateOrderTotalCents,
  centsToMoney,
  moneyToCents,
} from "../utils/money.js";

function assertIn2025(iso: string, label: string, errors: string[]): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    errors.push(`${label} is not a valid ISO timestamp: "${iso}"`);
    return 0;
  }
  if (ms < YEAR_START_MS || ms > YEAR_END_MS) {
    errors.push(`${label} (${iso}) is outside 2025-01-01 to 2025-12-31 UTC.`);
  }
  return ms;
}

export function validateDataset(dataset: GeneratedDataset): ValidationResult {
  const errors: string[] = [];

  // 1. Exact record counts
  if (dataset.customers.length !== EXPECTED_COUNTS.customers) {
    errors.push(`Expected ${EXPECTED_COUNTS.customers} customers, got ${dataset.customers.length}.`);
  }
  if (dataset.categories.length !== EXPECTED_COUNTS.categories) {
    errors.push(`Expected ${EXPECTED_COUNTS.categories} categories, got ${dataset.categories.length}.`);
  }
  if (dataset.products.length !== EXPECTED_COUNTS.products) {
    errors.push(`Expected ${EXPECTED_COUNTS.products} products, got ${dataset.products.length}.`);
  }
  if (dataset.orders.length !== EXPECTED_COUNTS.orders) {
    errors.push(`Expected ${EXPECTED_COUNTS.orders} orders, got ${dataset.orders.length}.`);
  }
  if (dataset.orderItems.length !== EXPECTED_COUNTS.orderItems) {
    errors.push(`Expected ${EXPECTED_COUNTS.orderItems} order items, got ${dataset.orderItems.length}.`);
  }
  if (dataset.payments.length !== EXPECTED_COUNTS.payments) {
    errors.push(`Expected ${EXPECTED_COUNTS.payments} payments, got ${dataset.payments.length}.`);
  }

  const totalRecords =
    dataset.customers.length +
    dataset.categories.length +
    dataset.products.length +
    dataset.orders.length +
    dataset.orderItems.length +
    dataset.payments.length;

  if (totalRecords !== EXPECTED_COUNTS.total) {
    errors.push(`Expected ${EXPECTED_COUNTS.total} total records, got ${totalRecords}.`);
  }

  // 2. Customers uniqueness & timestamps
  const customerIds = new Set<string>();
  const customerEmails = new Set<string>();
  for (const c of dataset.customers) {
    if (customerIds.has(c.id)) errors.push(`Duplicate customer id: ${c.id}`);
    customerIds.add(c.id);
    if (customerEmails.has(c.email)) errors.push(`Duplicate customer email: ${c.email}`);
    customerEmails.add(c.email);
    if (c.status !== "active" && c.status !== "inactive") {
      errors.push(`Invalid customer status "${c.status}" for ${c.id}`);
    }
    const createdMs = assertIn2025(c.created_at, `customer(${c.id}).created_at`, errors);
    const updatedMs = assertIn2025(c.updated_at, `customer(${c.id}).updated_at`, errors);
    if (updatedMs < createdMs) {
      errors.push(`customer(${c.id}).updated_at precedes created_at.`);
    }
  }

  // 3. Categories uniqueness & timestamps
  const categoryIds = new Set<string>();
  const categoryNames = new Set<string>();
  for (const cat of dataset.categories) {
    if (categoryIds.has(cat.id)) errors.push(`Duplicate category id: ${cat.id}`);
    categoryIds.add(cat.id);
    if (categoryNames.has(cat.name)) errors.push(`Duplicate category name: ${cat.name}`);
    categoryNames.add(cat.name);
    assertIn2025(cat.created_at, `category(${cat.id}).created_at`, errors);
    assertIn2025(cat.updated_at, `category(${cat.id}).updated_at`, errors);
  }

  // 4. Products uniqueness, FKs, category distribution, positive prices
  const productIds = new Set<string>();
  const productSkus = new Set<string>();
  const productsPerCategory = new Map<string, number>();
  const productStatusDistribution: Record<ProductStatus, number> = {
    active: 0,
    inactive: 0,
    discontinued: 0,
  };

  for (const p of dataset.products) {
    if (productIds.has(p.id)) errors.push(`Duplicate product id: ${p.id}`);
    productIds.add(p.id);
    if (productSkus.has(p.sku)) errors.push(`Duplicate product sku: ${p.sku}`);
    productSkus.add(p.sku);
    if (!categoryIds.has(p.category_id)) {
      errors.push(`Product ${p.id} references missing category_id ${p.category_id}`);
    }
    productsPerCategory.set(p.category_id, (productsPerCategory.get(p.category_id) ?? 0) + 1);
    const priceCents = moneyToCents(p.price);
    if (priceCents <= 0) {
      errors.push(`Product ${p.sku} must have price > 0, got ${p.price}`);
    }
    productStatusDistribution[p.status] = (productStatusDistribution[p.status] ?? 0) + 1;
    assertIn2025(p.created_at, `product(${p.id}).created_at`, errors);
    assertIn2025(p.updated_at, `product(${p.id}).updated_at`, errors);
  }

  for (const cat of dataset.categories) {
    const count = productsPerCategory.get(cat.id) ?? 0;
    if (count !== EXPECTED_COUNTS.productsPerCategory) {
      errors.push(
        `Category "${cat.name}" has ${count} products, expected ${EXPECTED_COUNTS.productsPerCategory}.`,
      );
    }
  }

  // 5. Orders uniqueness, FKs, status distribution, month coverage, lifecycle timestamps
  const orderIds = new Set<string>();
  const orderNumbers = new Set<string>();
  const orderById = new Map(dataset.orders.map((o) => [o.id, o]));
  const ordersPerCustomer = new Map<string, number>();
  const orderStatusDistribution: Record<OrderStatus, number> = {
    pending: 0,
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };
  const activeCustomerIds = new Set<string>();
  const monthsSeen = new Set<number>();

  for (const o of dataset.orders) {
    if (orderIds.has(o.id)) errors.push(`Duplicate order id: ${o.id}`);
    orderIds.add(o.id);
    if (orderNumbers.has(o.order_number)) errors.push(`Duplicate order_number: ${o.order_number}`);
    orderNumbers.add(o.order_number);
    if (!customerIds.has(o.customer_id)) {
      errors.push(`Order ${o.order_number} references missing customer_id ${o.customer_id}`);
    }

    ordersPerCustomer.set(o.customer_id, (ordersPerCustomer.get(o.customer_id) ?? 0) + 1);
    orderStatusDistribution[o.status] = (orderStatusDistribution[o.status] ?? 0) + 1;
    if (o.status === "delivered") {
      activeCustomerIds.add(o.customer_id);
    }

    const orderedMs = assertIn2025(o.ordered_at, `order(${o.order_number}).ordered_at`, errors);
    monthsSeen.add(new Date(orderedMs).getUTCMonth());

    const confirmedMs =
      o.confirmed_at !== null
        ? assertIn2025(o.confirmed_at, `order(${o.order_number}).confirmed_at`, errors)
        : null;
    const shippedMs =
      o.shipped_at !== null
        ? assertIn2025(o.shipped_at, `order(${o.order_number}).shipped_at`, errors)
        : null;
    const deliveredMs =
      o.delivered_at !== null
        ? assertIn2025(o.delivered_at, `order(${o.order_number}).delivered_at`, errors)
        : null;
    const cancelledMs =
      o.cancelled_at !== null
        ? assertIn2025(o.cancelled_at, `order(${o.order_number}).cancelled_at`, errors)
        : null;

    if (o.status === "delivered" && deliveredMs === null) {
      errors.push(`Delivered order ${o.order_number} is missing delivered_at.`);
    }
    if (o.status !== "delivered" && deliveredMs !== null) {
      errors.push(`Non-delivered order ${o.order_number} (${o.status}) must not have delivered_at.`);
    }
    if (o.status === "cancelled" && cancelledMs === null) {
      errors.push(`Cancelled order ${o.order_number} is missing cancelled_at.`);
    }
    if (o.status !== "cancelled" && cancelledMs !== null) {
      errors.push(`Non-cancelled order ${o.order_number} (${o.status}) must not have cancelled_at.`);
    }
    if (o.status === "shipped" && shippedMs === null) {
      errors.push(`Shipped order ${o.order_number} is missing shipped_at.`);
    }
    if (o.status === "cancelled" && shippedMs !== null) {
      errors.push(`Cancelled order ${o.order_number} must not have shipped_at.`);
    }

    if (confirmedMs !== null && confirmedMs < orderedMs) {
      errors.push(`Order ${o.order_number}: confirmed_at precedes ordered_at.`);
    }
    if (shippedMs !== null) {
      const prev = confirmedMs ?? orderedMs;
      if (shippedMs < prev) {
        errors.push(`Order ${o.order_number}: shipped_at precedes confirmed_at/ordered_at.`);
      }
    }
    if (deliveredMs !== null) {
      const prev = shippedMs ?? confirmedMs ?? orderedMs;
      if (deliveredMs < prev) {
        errors.push(`Order ${o.order_number}: delivered_at precedes shipped_at.`);
      }
    }
    if (cancelledMs !== null && cancelledMs < orderedMs) {
      errors.push(`Order ${o.order_number}: cancelled_at precedes ordered_at.`);
    }

    // Order financial check against itself
    const subtotalCents = moneyToCents(o.subtotal);
    const discountCents = moneyToCents(o.discount_amount);
    const taxCents = moneyToCents(o.tax_amount);
    const shippingCents = moneyToCents(o.shipping_amount);
    const totalCents = moneyToCents(o.total_amount);

    if (subtotalCents < 0 || discountCents < 0 || taxCents < 0 || shippingCents < 0 || totalCents < 0) {
      errors.push(`Order ${o.order_number} contains negative monetary amount.`);
    }
    if (discountCents > subtotalCents) {
      errors.push(`Order ${o.order_number}: discount (${o.discount_amount}) exceeds subtotal (${o.subtotal}).`);
    }
    const expectedTotal = calculateOrderTotalCents(subtotalCents, discountCents, taxCents, shippingCents);
    if (totalCents !== expectedTotal) {
      errors.push(
        `Order ${o.order_number}: total_amount ${o.total_amount} != calculated ${centsToMoney(expectedTotal)}.`,
      );
    }
  }

  if (monthsSeen.size !== 12) {
    errors.push(`Orders must span all 12 months of 2025, found ${monthsSeen.size}.`);
  }

  for (const status of Object.keys(ORDER_STATUS_COUNTS) as OrderStatus[]) {
    if (orderStatusDistribution[status] !== ORDER_STATUS_COUNTS[status]) {
      errors.push(
        `Order status "${status}" has ${orderStatusDistribution[status]} records, expected ${ORDER_STATUS_COUNTS[status]}.`,
      );
    }
  }

  // Customer order distribution
  let zeroOrders = 0;
  let oneOrder = 0;
  let multipleOrders = 0;
  for (const c of dataset.customers) {
    const count = ordersPerCustomer.get(c.id) ?? 0;
    if (count === 0) zeroOrders++;
    else if (count === 1) oneOrder++;
    else multipleOrders++;
  }
  if (zeroOrders !== EXPECTED_COUNTS.customersZeroOrders) {
    errors.push(`Expected ${EXPECTED_COUNTS.customersZeroOrders} customers with 0 orders, got ${zeroOrders}.`);
  }
  if (oneOrder !== EXPECTED_COUNTS.customersOneOrder) {
    errors.push(`Expected ${EXPECTED_COUNTS.customersOneOrder} customers with 1 order, got ${oneOrder}.`);
  }
  if (multipleOrders !== EXPECTED_COUNTS.customersMultipleOrders) {
    errors.push(
      `Expected ${EXPECTED_COUNTS.customersMultipleOrders} customers with multiple orders, got ${multipleOrders}.`,
    );
  }

  // 6. Order items validation & reconciliation with orders
  const itemIds = new Set<string>();
  const purchasedProductIds = new Set<string>();
  const itemSubtotalByOrder = new Map<string, number>();
  const itemDiscountByOrder = new Map<string, number>();
  const itemCountByOrder = new Map<string, number>();

  for (const item of dataset.orderItems) {
    if (itemIds.has(item.id)) errors.push(`Duplicate order_item id: ${item.id}`);
    itemIds.add(item.id);
    if (!orderIds.has(item.order_id)) {
      errors.push(`Order item ${item.id} references missing order_id ${item.order_id}`);
    }
    if (!productIds.has(item.product_id)) {
      errors.push(`Order item ${item.id} references missing product_id ${item.product_id}`);
    }
    purchasedProductIds.add(item.product_id);

    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      errors.push(`Order item ${item.id} must have integer quantity > 0, got ${item.quantity}.`);
    }
    const unitPriceCents = moneyToCents(item.unit_price);
    const discountCents = moneyToCents(item.discount_amount);
    const lineTotalCents = moneyToCents(item.line_total);
    const grossCents = item.quantity * unitPriceCents;

    if (unitPriceCents < 0) errors.push(`Order item ${item.id} has negative unit_price.`);
    if (discountCents < 0 || discountCents > grossCents) {
      errors.push(`Order item ${item.id} has invalid discount_amount ${item.discount_amount}.`);
    }
    const expectedLineTotal = calculateLineTotalCents(item.quantity, unitPriceCents, discountCents);
    if (lineTotalCents !== expectedLineTotal) {
      errors.push(
        `Order item ${item.id}: line_total ${item.line_total} != calculated ${centsToMoney(expectedLineTotal)}.`,
      );
    }

    itemSubtotalByOrder.set(item.order_id, (itemSubtotalByOrder.get(item.order_id) ?? 0) + grossCents);
    itemDiscountByOrder.set(item.order_id, (itemDiscountByOrder.get(item.order_id) ?? 0) + discountCents);
    itemCountByOrder.set(item.order_id, (itemCountByOrder.get(item.order_id) ?? 0) + 1);
  }

  for (const o of dataset.orders) {
    const count = itemCountByOrder.get(o.id) ?? 0;
    if (count < 1) {
      errors.push(`Order ${o.order_number} has no order items.`);
    }
    const itemsSubtotal = itemSubtotalByOrder.get(o.id) ?? 0;
    const itemsDiscount = itemDiscountByOrder.get(o.id) ?? 0;
    if (moneyToCents(o.subtotal) !== itemsSubtotal) {
      errors.push(
        `Order ${o.order_number}: subtotal ${o.subtotal} != sum(item gross) ${centsToMoney(itemsSubtotal)}.`,
      );
    }
    if (moneyToCents(o.discount_amount) !== itemsDiscount) {
      errors.push(
        `Order ${o.order_number}: discount_amount ${o.discount_amount} != sum(item discounts) ${centsToMoney(itemsDiscount)}.`,
      );
    }
  }

  // 7. Payments validation
  const paymentIds = new Set<string>();
  const txRefs = new Set<string>();
  const paymentsByOrder = new Map<string, PaymentRecord[]>();

  let succeededCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let paymentsWithNoRefund = 0;
  let paymentsWithPartialRefund = 0;
  let paymentsWithFullRefund = 0;
  let totalRefundedCents = 0;

  for (const p of dataset.payments) {
    if (paymentIds.has(p.id)) errors.push(`Duplicate payment id: ${p.id}`);
    paymentIds.add(p.id);
    if (txRefs.has(p.transaction_reference)) {
      errors.push(`Duplicate transaction_reference: ${p.transaction_reference}`);
    }
    txRefs.add(p.transaction_reference);

    const order = orderById.get(p.order_id);
    if (!order) {
      errors.push(`Payment ${p.transaction_reference} references missing order_id ${p.order_id}`);
      continue;
    }

    const amountCents = moneyToCents(p.amount);
    const refundedCents = moneyToCents(p.refunded_amount);
    if (amountCents <= 0) {
      errors.push(`Payment ${p.transaction_reference} amount must be > 0.`);
    }
    if (amountCents !== moneyToCents(order.total_amount)) {
      errors.push(
        `Payment ${p.transaction_reference} amount ${p.amount} != order total ${order.total_amount}.`,
      );
    }
    if (refundedCents < 0 || refundedCents > amountCents) {
      errors.push(
        `Payment ${p.transaction_reference} refunded_amount ${p.refunded_amount} exceeds amount ${p.amount}.`,
      );
    }

    if (p.status === "succeeded") {
      succeededCount++;
      if (p.succeeded_at === null) {
        errors.push(`Succeeded payment ${p.transaction_reference} is missing succeeded_at.`);
      }
      if (refundedCents === 0) paymentsWithNoRefund++;
      else if (refundedCents < amountCents) paymentsWithPartialRefund++;
      else paymentsWithFullRefund++;
    } else {
      if (p.status === "failed") failedCount++;
      else pendingCount++;
      if (p.succeeded_at !== null) {
        errors.push(`Non-succeeded payment ${p.transaction_reference} must not have succeeded_at.`);
      }
      if (refundedCents !== 0) {
        errors.push(`Non-succeeded payment ${p.transaction_reference} cannot have a refund.`);
      }
    }

    totalRefundedCents += refundedCents;

    const attemptedMs = assertIn2025(p.attempted_at, `payment(${p.transaction_reference}).attempted_at`, errors);
    const orderedMs = Date.parse(order.ordered_at);
    if (attemptedMs < orderedMs) {
      errors.push(`Payment ${p.transaction_reference}: attempted_at precedes order.ordered_at.`);
    }
    if (p.succeeded_at !== null) {
      const succeededMs = assertIn2025(p.succeeded_at, `payment(${p.transaction_reference}).succeeded_at`, errors);
      if (succeededMs < attemptedMs) {
        errors.push(`Payment ${p.transaction_reference}: succeeded_at precedes attempted_at.`);
      }
      const updatedMs = assertIn2025(p.updated_at, `payment(${p.transaction_reference}).updated_at`, errors);
      if (updatedMs < succeededMs) {
        errors.push(`Payment ${p.transaction_reference}: updated_at precedes succeeded_at.`);
      }
    }

    const list = paymentsByOrder.get(p.order_id) ?? [];
    list.push(p);
    paymentsByOrder.set(p.order_id, list);
  }

  let ordersWithOneAttempt = 0;
  let ordersWithTwoAttempts = 0;
  let deliveredGrossCents = 0;
  let deliveredRefundedCents = 0;

  for (const o of dataset.orders) {
    const attempts = (paymentsByOrder.get(o.id) ?? []).sort(
      (a, b) => a.attempt_number - b.attempt_number,
    );
    if (attempts.length === 0) {
      errors.push(`Order ${o.order_number} has no payment attempts.`);
      continue;
    }
    if (attempts.length > EXPECTED_COUNTS.maxPaymentAttemptsPerOrder) {
      errors.push(
        `Order ${o.order_number} has ${attempts.length} payment attempts (max ${EXPECTED_COUNTS.maxPaymentAttemptsPerOrder}).`,
      );
    }
    if (attempts.length === 1) ordersWithOneAttempt++;
    if (attempts.length === 2) ordersWithTwoAttempts++;

    for (let i = 0; i < attempts.length; i++) {
      const expectedAttemptNum = i + 1;
      if (attempts[i]!.attempt_number !== expectedAttemptNum) {
        errors.push(
          `Order ${o.order_number} has non-sequential attempt_number ${attempts[i]!.attempt_number} at index ${i}.`,
        );
      }
    }

    if (attempts.length === 2) {
      const first = attempts[0]!;
      const second = attempts[1]!;
      if (first.status !== "failed") {
        errors.push(`Order ${o.order_number}: retry attempt 2 must follow a failed attempt 1.`);
      }
      if (Date.parse(second.attempted_at) <= Date.parse(first.attempted_at)) {
        errors.push(`Order ${o.order_number}: retry attempt_at must be strictly after attempt 1.`);
      }
    }

    const succeededPayments = attempts.filter((a) => a.status === "succeeded");
    if (o.status === "delivered") {
      if (succeededPayments.length === 0) {
        errors.push(`Delivered order ${o.order_number} has no successful payment.`);
      }
      deliveredGrossCents += moneyToCents(o.total_amount);
      for (const sp of succeededPayments) {
        deliveredRefundedCents += moneyToCents(sp.refunded_amount);
      }
    }
  }

  if (ordersWithTwoAttempts !== EXPECTED_COUNTS.ordersWithRetry) {
    errors.push(
      `Expected ${EXPECTED_COUNTS.ordersWithRetry} orders with payment retries, got ${ordersWithTwoAttempts}.`,
    );
  }
  if (ordersWithOneAttempt !== EXPECTED_COUNTS.ordersWithoutRetry) {
    errors.push(
      `Expected ${EXPECTED_COUNTS.ordersWithoutRetry} orders with 1 payment attempt, got ${ordersWithOneAttempt}.`,
    );
  }

  const netRevenueCents = deliveredGrossCents - deliveredRefundedCents;

  const summary: DatasetSummary = {
    totalRecords,
    counts: {
      customers: dataset.customers.length,
      categories: dataset.categories.length,
      products: dataset.products.length,
      orders: dataset.orders.length,
      orderItems: dataset.orderItems.length,
      payments: dataset.payments.length,
    },
    customerOrderDistribution: {
      zeroOrders,
      oneOrder,
      multipleOrders,
    },
    orderStatusDistribution,
    paymentStats: {
      totalAttempts: dataset.payments.length,
      ordersWithOneAttempt,
      ordersWithTwoAttempts,
      succeeded: succeededCount,
      failed: failedCount,
      pending: pendingCount,
      paymentsWithNoRefund,
      paymentsWithPartialRefund,
      paymentsWithFullRefund,
    },
    productStats: {
      neverPurchasedCount: dataset.products.length - purchasedProductIds.size,
      statusDistribution: productStatusDistribution,
    },
    financials: {
      currency: dataset.currency,
      deliveredGrossTotal: centsToMoney(deliveredGrossCents),
      totalRefunded: centsToMoney(totalRefundedCents),
      netRevenue: centsToMoney(netRevenueCents),
      activeCustomers: activeCustomerIds.size,
    },
  };

  return {
    valid: errors.length === 0,
    errors,
    summary,
  };
}
