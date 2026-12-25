export type CustomerStatus = "active" | "inactive";
export type ProductStatus = "active" | "inactive" | "discontinued";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";
export type PaymentMethod = "card" | "upi" | "net_banking" | "wallet";
export type PaymentStatus = "pending" | "succeeded" | "failed";

/**
 * Exact monetary string formatted to 2 decimal places (PostgreSQL NUMERIC(12,2)).
 * All intermediate calculations use integer cents to avoid floating-point errors.
 */
export type MoneyString = string;

export interface CustomerRecord {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  status: CustomerStatus;
  created_at: string;
  updated_at: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductRecord {
  id: string;
  category_id: string;
  name: string;
  sku: string;
  description: string | null;
  price: MoneyString;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export interface OrderRecord {
  id: string;
  customer_id: string;
  order_number: string;
  status: OrderStatus;
  subtotal: MoneyString;
  discount_amount: MoneyString;
  tax_amount: MoneyString;
  shipping_amount: MoneyString;
  total_amount: MoneyString;
  ordered_at: string;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: MoneyString;
  discount_amount: MoneyString;
  line_total: MoneyString;
  created_at: string;
  updated_at: string;
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  transaction_reference: string;
  attempt_number: number;
  payment_method: PaymentMethod;
  status: PaymentStatus;
  amount: MoneyString;
  refunded_amount: MoneyString;
  attempted_at: string;
  succeeded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeneratedDataset {
  seed: number;
  currency: string;
  customers: CustomerRecord[];
  categories: CategoryRecord[];
  products: ProductRecord[];
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  payments: PaymentRecord[];
}

export interface GeneratorConfig {
  seed: number;
  currency: string;
  taxRateBps: number;
  targetSchema: string;
  batchSize: number;
  resetData: boolean;
  dryRun: boolean;
}

export interface DatabaseConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  ssl: boolean;
}

export interface DatasetSummary {
  totalRecords: number;
  counts: {
    customers: number;
    categories: number;
    products: number;
    orders: number;
    orderItems: number;
    payments: number;
  };
  customerOrderDistribution: {
    zeroOrders: number;
    oneOrder: number;
    multipleOrders: number;
  };
  orderStatusDistribution: Record<OrderStatus, number>;
  paymentStats: {
    totalAttempts: number;
    ordersWithOneAttempt: number;
    ordersWithTwoAttempts: number;
    succeeded: number;
    failed: number;
    pending: number;
    paymentsWithNoRefund: number;
    paymentsWithPartialRefund: number;
    paymentsWithFullRefund: number;
  };
  productStats: {
    neverPurchasedCount: number;
    statusDistribution: Record<ProductStatus, number>;
  };
  financials: {
    currency: string;
    deliveredGrossTotal: MoneyString;
    totalRefunded: MoneyString;
    netRevenue: MoneyString;
    activeCustomers: number;
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  summary: DatasetSummary;
}

/**
 * Exact target counts required by the schema specification.
 */
export const EXPECTED_COUNTS = {
  customers: 100,
  categories: 6,
  products: 30,
  productsPerCategory: 5,
  orders: 300,
  orderItems: 750,
  payments: 330,
  total: 1516,
  customersZeroOrders: 15,
  customersOneOrder: 25,
  customersMultipleOrders: 60,
  ordersWithRetry: 30,
  ordersWithoutRetry: 270,
  maxPaymentAttemptsPerOrder: 2,
} as const;

export const ORDER_STATUS_COUNTS: Record<OrderStatus, number> = {
  delivered: 210,
  cancelled: 30,
  pending: 15,
  confirmed: 15,
  processing: 15,
  shipped: 15,
};
