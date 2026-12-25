# InsightAgent — E-commerce Database Schema Design

**Document type:** Database Design Specification  
**Database:** PostgreSQL  
**Schema:** `ecommerce`  
**Purpose:** Synthetic e-commerce business data for AI-powered business analysis.

---

# 1. Overview

The `ecommerce` schema stores synthetic e-commerce business data that InsightAgent will analyze through natural-language questions.

The database must represent a realistic e-commerce business, including:

- Customers.
- Product categories.
- Products.
- Customer orders.
- Order line items.
- Payment attempts.
- Payment failures and retries.
- Partial and full refunds.

The schema must support analytical questions involving revenue, orders, products, categories, customers, payments, refunds, and time-based comparisons.

## 1.1 Database Entities

The database consists of six tables:

| Table | Purpose |
|---|---|
| `customers` | Stores customer information. |
| `categories` | Stores product categories. |
| `products` | Stores products belonging to categories. |
| `orders` | Stores customer orders and their financial summaries. |
| `order_items` | Stores individual products within orders. |
| `payments` | Stores payment attempts and refund amounts. |

## 1.2 Entity Relationship Overview

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    CATEGORIES ||--o{ PRODUCTS : contains
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : included_in
    ORDERS ||--|{ PAYMENTS : has_attempts

    CUSTOMERS {
        uuid id PK
        varchar first_name
        varchar last_name
        varchar email UK
        varchar phone
        varchar status
        timestamptz created_at
    }

    CATEGORIES {
        uuid id PK
        varchar name UK
        text description
        timestamptz created_at
    }

    PRODUCTS {
        uuid id PK
        uuid category_id FK
        varchar name
        varchar sku UK
        text description
        numeric price
        varchar status
        timestamptz created_at
    }

    ORDERS {
        uuid id PK
        uuid customer_id FK
        varchar order_number UK
        varchar status
        numeric subtotal
        numeric discount_amount
        numeric tax_amount
        numeric shipping_amount
        numeric total_amount
        timestamptz ordered_at
        timestamptz shipped_at
        timestamptz delivered_at
        timestamptz cancelled_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        integer quantity
        numeric unit_price
        numeric discount_amount
        numeric line_total
    }

    PAYMENTS {
        uuid id PK
        uuid order_id FK
        varchar transaction_reference UK
        integer attempt_number
        varchar payment_method
        varchar status
        numeric amount
        numeric refunded_amount
        timestamptz attempted_at
        timestamptz succeeded_at
    }
```

---

# 2. Database Conventions

## 2.1 Primary Keys

- Every table uses a UUID primary key.
- UUIDs are generated using PostgreSQL `gen_random_uuid()`.

## 2.2 Timestamps

Use `TIMESTAMPTZ` for timestamp columns.

Store timestamps in UTC.

## 2.3 Monetary Values

Use:

`NUMERIC(12,2)`

Do not use floating-point types for financial values.

All monetary amounts in the initial sample dataset should use one consistent currency. The currency should be explicitly configured for the dataset rather than inferred from the database server's locale.

## 2.4 Foreign Keys

Use explicit foreign-key constraints to maintain referential integrity.

## 2.5 Naming

- Table names: lowercase plural snake_case.
- Column names: lowercase snake_case.
- Primary key: `id`.
- Foreign keys: referenced entity name followed by `_id`.
- Timestamps: descriptive names ending in `_at`.

---

# 3. Table Definitions

## 3.1 customers

Stores customer information.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique customer identifier. |
| first_name | VARCHAR(100) | NOT NULL | Customer first name. |
| last_name | VARCHAR(100) | NOT NULL | Customer last name. |
| email | VARCHAR(255) | UNIQUE, NOT NULL | Customer email address. |
| phone | VARCHAR(30) | NULL | Customer phone number. |
| status | VARCHAR(20) | NOT NULL | Customer account status. |
| created_at | TIMESTAMPTZ | NOT NULL | Customer creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Customer Status Values

- `active`
- `inactive`

### Business Rules

1. Every customer has a unique email address.
2. Customers can place multiple orders.
3. Customers without orders are valid records.
4. Customer status represents account status, not purchasing activity.
5. Customer purchasing activity is determined from delivered orders.

### Relationships

- One customer can have multiple orders.
- An order must belong to exactly one customer.

---

## 3.2 categories

Stores product categories.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique category identifier. |
| name | VARCHAR(150) | UNIQUE, NOT NULL | Category name. |
| description | TEXT | NULL | Category description. |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Business Rules

1. Category names must be unique.
2. A category can contain multiple products.
3. A category can exist without products.
4. Every product belongs to exactly one category.

---

## 3.3 products

Stores product catalog information.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique product identifier. |
| category_id | UUID | FK, NOT NULL | Associated category. |
| name | VARCHAR(255) | NOT NULL | Product name. |
| sku | VARCHAR(100) | UNIQUE, NOT NULL | Stock keeping unit. |
| description | TEXT | NULL | Product description. |
| price | NUMERIC(12,2) | NOT NULL | Current product selling price. |
| status | VARCHAR(20) | NOT NULL | Product status. |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Product Status Values

- `active`
- `inactive`
- `discontinued`

### Business Rules

1. Every product belongs to one category.
2. Product SKU must be unique.
3. Product price must be greater than zero.
4. Products can exist without any orders.
5. Product status does not determine whether a historical order item is valid.
6. The current product price must not be used to reconstruct historical order values.

**Important:** Historical selling prices are stored in `order_items.unit_price`.

This allows product prices to change without affecting historical transactions.

---

## 3.4 orders

Stores customer orders and their financial summaries.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique order identifier. |
| customer_id | UUID | FK, NOT NULL | Customer who placed the order. |
| order_number | VARCHAR(50) | UNIQUE, NOT NULL | Human-readable order reference. |
| status | VARCHAR(30) | NOT NULL | Current order status. |
| subtotal | NUMERIC(12,2) | NOT NULL | Total before discounts, taxes, and shipping. |
| discount_amount | NUMERIC(12,2) | NOT NULL | Total order discount. |
| tax_amount | NUMERIC(12,2) | NOT NULL | Total tax amount. |
| shipping_amount | NUMERIC(12,2) | NOT NULL | Shipping charges. |
| total_amount | NUMERIC(12,2) | NOT NULL | Final order amount. |
| ordered_at | TIMESTAMPTZ | NOT NULL | Order creation time. |
| confirmed_at | TIMESTAMPTZ | NULL | Order confirmation time. |
| shipped_at | TIMESTAMPTZ | NULL | Shipment time. |
| delivered_at | TIMESTAMPTZ | NULL | Delivery time. |
| cancelled_at | TIMESTAMPTZ | NULL | Cancellation time. |
| created_at | TIMESTAMPTZ | NOT NULL | Record creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Order Status Values

- `pending`
- `confirmed`
- `processing`
- `shipped`
- `delivered`
- `cancelled`

### Order Financial Calculation

The final order amount is calculated as:

\[
\text{Total Amount} =
\text{Subtotal}
-\text{Discount}
+\text{Tax}
+\text{Shipping}
\]

Where:

\[
\text{Subtotal} =
\sum(\text{Quantity} \times \text{Unit Price})
\]

\[
\text{Discount} =
\sum(\text{Order Item Discounts})
\]

The `total_amount` column stores the final order amount.

### Business Rules

1. Every order belongs to exactly one customer.
2. Every order must contain at least one order item.
3. Every order must have at least one payment attempt.
4. A delivered order must have a successful payment.
5. A cancelled order must not have a delivery timestamp.
6. A delivered order must have a delivery timestamp.
7. Shipment and delivery timestamps must follow a valid chronological sequence.
8. Order totals must match their line items and applicable adjustments.
9. Historical order information must remain unchanged when current product prices change.

The requirement that every order has an item and payment is a cross-table business constraint. It must be verified by the data-generation script and application logic rather than relying on an ordinary row-level CHECK constraint.

---

## 3.5 order_items

Stores individual products included in an order.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique order-item identifier. |
| order_id | UUID | FK, NOT NULL | Associated order. |
| product_id | UUID | FK, NOT NULL | Purchased product. |
| quantity | INTEGER | NOT NULL | Purchased quantity. |
| unit_price | NUMERIC(12,2) | NOT NULL | Historical selling price per unit. |
| discount_amount | NUMERIC(12,2) | NOT NULL | Discount applied to this line. |
| line_total | NUMERIC(12,2) | NOT NULL | Final line amount after discount. |
| created_at | TIMESTAMPTZ | NOT NULL | Record creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Line Total Calculation

\[
\text{Line Total} =
(\text{Quantity} \times \text{Unit Price})
-\text{Discount Amount}
\]

### Business Rules

1. Every order item belongs to exactly one order.
2. Every order item references an existing product.
3. Quantity must be greater than zero.
4. Unit price must be non-negative.
5. Discount must be non-negative.
6. Discount must not exceed the gross line amount.
7. Line total must match the calculated value.
8. Multiple products can appear in one order.
9. The same product may appear in multiple orders.

The historical unit price must be stored directly in the order item. Never calculate historical revenue using `products.price`.

---

## 3.6 payments

Stores payment attempts associated with orders.

This table represents individual payment attempts, not just the final payment state of an order.

It supports failed payments, retries, successful payments, and refunds.

### Columns

| Column | Data type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Unique payment record identifier. |
| order_id | UUID | FK, NOT NULL | Associated order. |
| transaction_reference | VARCHAR(150) | UNIQUE, NOT NULL | Unique transaction reference. |
| attempt_number | INTEGER | NOT NULL | Attempt sequence for the order. |
| payment_method | VARCHAR(30) | NOT NULL | Payment method. |
| status | VARCHAR(20) | NOT NULL | Payment attempt status. |
| amount | NUMERIC(12,2) | NOT NULL | Attempted payment amount. |
| refunded_amount | NUMERIC(12,2) | NOT NULL | Amount refunded from this successful payment. |
| attempted_at | TIMESTAMPTZ | NOT NULL | Payment attempt timestamp. |
| succeeded_at | TIMESTAMPTZ | NULL | Successful payment timestamp. |
| created_at | TIMESTAMPTZ | NOT NULL | Record creation timestamp. |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp. |

### Payment Status Values

- `pending`
- `succeeded`
- `failed`

### Payment Method Values

Use realistic payment methods supported by the generator, such as:

- `card`
- `upi`
- `net_banking`
- `wallet`

These values describe the synthetic dataset. The actual implementation should use the approved values defined in the SQL schema.

### Payment Retry Rules

1. Every order must have at least one payment attempt.
2. Every payment attempt belongs to exactly one order.
3. An order may have multiple payment attempts.
4. The attempt number starts at 1.
5. Attempt numbers must be unique within an order.
6. A retry must occur after the previous failed attempt.
7. Failed payment attempts must not count as successful collections.
8. A delivered order must have at least one successful payment.
9. A payment attempt must have a unique transaction reference.

### Refund Representation

Refunds are represented using the `refunded_amount` column.

There is no separate refund table in this initial design.

Rules:

- Refunds are associated with a successful payment.
- Refund amounts must be non-negative.
- Refunded amount must never exceed the successful payment amount.
- Failed payments cannot have refunds.
- A zero refund means no refund.
- A refund equal to the payment amount represents a full refund.
- A refund smaller than the payment amount represents a partial refund.

A payment can therefore have:

| Payment amount | Refunded amount | Meaning |
|---:|---:|---|
| 1,000.00 | 0.00 | No refund |
| 1,000.00 | 300.00 | Partial refund |
| 1,000.00 | 1,000.00 | Full refund |

This model stores the aggregate refunded amount per payment. It does not maintain individual refund transactions or refund-event history.

---

# 4. Business Rules and Metric Definitions

These definitions are authoritative for the initial dataset.

They should also be maintained in version-controlled YAML metadata files.

## 4.1 Revenue

Revenue is defined as:

**Delivered order totals minus refunds.**

Conceptually:

\[
Revenue =
\sum(\text{Delivered Order Total})
-
\sum(\text{Refunded Amount})
\]

Important:

- Only delivered orders contribute to revenue.
- Cancelled orders do not contribute.
- Pending, confirmed, processing, and shipped orders do not contribute.
- Failed payment attempts do not contribute.
- Refunds reduce revenue.
- Do not count payment retries multiple times.
- Do not subtract failed or pending payments.

For the initial schema, refund amounts are stored at payment level. Therefore, the agent must associate refunds with their orders through `payments.order_id`.

## 4.2 Active Customer

A customer is active if they have placed at least one delivered order.

Conceptually:

\[
ActiveCustomer =
\text{Customer with at least one delivered order}
\]

A customer who has only pending, cancelled, or processing orders is not active under this definition.

Customer account status (`customers.status`) is independent of this analytical definition.

## 4.3 Order Count

Order count is the number of distinct orders.

Payment attempts must never be counted as orders.

## 4.4 Average Order Value

For the initial design:

\[
AOV =
\frac{\text{Revenue}}{\text{Number of Delivered Orders}}
\]

Use the revenue definition above. Refunds reduce the numerator.

If an analysis uses a different AOV definition, it must explicitly state that definition rather than silently changing the metric.

## 4.5 Refund Amount

Total refunded amount is the sum of `payments.refunded_amount` associated with the relevant orders.

Do not count a failed payment as a refund.

---

# 5. Analytical Capabilities

The generated dataset must support the following categories of business questions.

## 5.1 Revenue Analysis

Examples:

- What was total revenue in 2025?
- What was revenue in each month?
- Which quarter generated the most revenue?
- What was the month-over-month revenue growth?
- How much revenue was lost through refunds?
- What percentage of delivered order value was refunded?

## 5.2 Order Analysis

Examples:

- How many orders were placed?
- How many orders were delivered?
- What is the order status distribution?
- Which months had the most orders?
- What is the average delivered order value?
- How many orders were cancelled?

## 5.3 Product Analysis

Examples:

- Which products generated the highest sales volume?
- Which products generated the most revenue?
- Which products were never purchased?
- Which products have the lowest sales?
- What is the category-wise product performance?

Historical product sales must use `order_items.unit_price` and delivered order status.

## 5.4 Category Analysis

Examples:

- Which category generated the most revenue?
- Which category has the highest sales volume?
- What is the monthly category performance?
- Which categories have products that were never purchased?

Important limitation:

Because refunds are stored at payment level rather than allocated to individual products, exact net revenue after refunds at product or category level cannot be calculated without an additional refund-allocation rule.

Do not invent such an allocation.

Product and category gross sales can still be calculated from delivered order items.

## 5.5 Customer Analysis

Examples:

- How many unique customers placed orders?
- How many active customers exist?
- Who are the highest-value customers?
- Which customers placed the most orders?
- How many customers placed only one order?
- What is the repeat-customer distribution?

## 5.6 Payment Analysis

Examples:

- How many successful payments occurred?
- How many payment attempts failed?
- What is the payment success rate?
- How many orders required retries?
- Which payment methods are most frequently used?
- How much was refunded?

Payment success rate should count payment attempts, not distinct orders, unless explicitly defined otherwise.

---

# 6. Indexing Strategy

Create indexes for common analytical joins and filtering patterns.

Recommended indexes:

| Table | Index |
|---|---|
| customers | `email` unique index |
| products | `category_id` |
| orders | `customer_id` |
| orders | `status` |
| orders | `ordered_at` |
| orders | `(status, ordered_at)` |
| order_items | `order_id` |
| order_items | `product_id` |
| payments | `order_id` |
| payments | `status` |
| payments | `(order_id, attempt_number)` unique |

Avoid creating unnecessary indexes.

The unique constraints should create their corresponding indexes automatically.

---

# 7. PostgreSQL Schema DDL

The following SQL defines the proposed physical structure.

Use it as the schema specification. Before applying it, compare it with any existing approved migrations to avoid creating conflicting or duplicate definitions.

```sql
CREATE SCHEMA IF NOT EXISTS ecommerce;

-- UUID generation
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================
-- CUSTOMERS
-- =========================================

CREATE TABLE ecommerce.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,

    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(30),

    status VARCHAR(20) NOT NULL DEFAULT 'active',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT customers_status_check
        CHECK (status IN ('active', 'inactive'))
);

-- =========================================
-- CATEGORIES
-- =========================================

CREATE TABLE ecommerce.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(150) NOT NULL UNIQUE,
    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================
-- PRODUCTS
-- =========================================

CREATE TABLE ecommerce.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID NOT NULL
        REFERENCES ecommerce.categories(id),

    name VARCHAR(255) NOT NULL,
    sku VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,

    price NUMERIC(12,2) NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'active',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT products_price_check
        CHECK (price > 0),

    CONSTRAINT products_status_check
        CHECK (
            status IN ('active', 'inactive', 'discontinued')
        )
);

-- =========================================
-- ORDERS
-- =========================================

CREATE TABLE ecommerce.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_id UUID NOT NULL
        REFERENCES ecommerce.customers(id),

    order_number VARCHAR(50) NOT NULL UNIQUE,

    status VARCHAR(30) NOT NULL,

    subtotal NUMERIC(12,2) NOT NULL,
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    shipping_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12,2) NOT NULL,

    ordered_at TIMESTAMPTZ NOT NULL,

    confirmed_at TIMESTAMPTZ,
    shipped_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT orders_status_check
        CHECK (
            status IN (
                'pending',
                'confirmed',
                'processing',
                'shipped',
                'delivered',
                'cancelled'
            )
        ),

    CONSTRAINT orders_amounts_check
        CHECK (
            subtotal >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
            AND shipping_amount >= 0
            AND total_amount >= 0
            AND discount_amount <= subtotal
        ),

    CONSTRAINT orders_total_check
        CHECK (
            total_amount =
                subtotal
                - discount_amount
                + tax_amount
                + shipping_amount
        ),

    CONSTRAINT orders_delivery_timestamp_check
        CHECK (
            (status = 'delivered' AND delivered_at IS NOT NULL)
            OR
            (status <> 'delivered' AND delivered_at IS NULL)
        ),

    CONSTRAINT orders_cancel_timestamp_check
        CHECK (
            (status = 'cancelled' AND cancelled_at IS NOT NULL)
            OR
            (status <> 'cancelled' AND cancelled_at IS NULL)
        )
);

-- =========================================
-- ORDER ITEMS
-- =========================================

CREATE TABLE ecommerce.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES ecommerce.orders(id),

    product_id UUID NOT NULL
        REFERENCES ecommerce.products(id),

    quantity INTEGER NOT NULL,

    unit_price NUMERIC(12,2) NOT NULL,

    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,

    line_total NUMERIC(12,2) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_items_quantity_check
        CHECK (quantity > 0),

    CONSTRAINT order_items_price_check
        CHECK (unit_price >= 0),

    CONSTRAINT order_items_discount_check
        CHECK (
            discount_amount >= 0
            AND discount_amount <= quantity * unit_price
        ),

    CONSTRAINT order_items_total_check
        CHECK (
            line_total =
                quantity * unit_price - discount_amount
        )
);

-- =========================================
-- PAYMENTS
-- =========================================

CREATE TABLE ecommerce.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES ecommerce.orders(id),

    transaction_reference VARCHAR(150) NOT NULL UNIQUE,

    attempt_number INTEGER NOT NULL,

    payment_method VARCHAR(30) NOT NULL,

    status VARCHAR(20) NOT NULL,

    amount NUMERIC(12,2) NOT NULL,

    refunded_amount NUMERIC(12,2) NOT NULL DEFAULT 0,

    attempted_at TIMESTAMPTZ NOT NULL,

    succeeded_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT payments_attempt_number_check
        CHECK (attempt_number > 0),

    CONSTRAINT payments_amount_check
        CHECK (amount > 0),

    CONSTRAINT payments_refunded_amount_check
        CHECK (
            refunded_amount >= 0
            AND refunded_amount <= amount
        ),

    CONSTRAINT payments_status_check
        CHECK (
            status IN ('pending', 'succeeded', 'failed')
        ),

    CONSTRAINT payments_method_check
        CHECK (
            payment_method IN (
                'card',
                'upi',
                'net_banking',
                'wallet'
            )
        ),

    CONSTRAINT payments_success_timestamp_check
        CHECK (
            (status = 'succeeded' AND succeeded_at IS NOT NULL)
            OR
            (status <> 'succeeded' AND succeeded_at IS NULL)
        ),

    CONSTRAINT payments_refund_status_check
        CHECK (
            refunded_amount = 0
            OR status = 'succeeded'
        ),

    CONSTRAINT payments_order_attempt_unique
        UNIQUE (order_id, attempt_number)
);

-- =========================================
-- INDEXES
-- =========================================

CREATE INDEX idx_products_category_id
    ON ecommerce.products(category_id);

CREATE INDEX idx_orders_customer_id
    ON ecommerce.orders(customer_id);

CREATE INDEX idx_orders_status
    ON ecommerce.orders(status);

CREATE INDEX idx_orders_ordered_at
    ON ecommerce.orders(ordered_at);

CREATE INDEX idx_orders_status_ordered_at
    ON ecommerce.orders(status, ordered_at);

CREATE INDEX idx_order_items_order_id
    ON ecommerce.order_items(order_id);

CREATE INDEX idx_order_items_product_id
    ON ecommerce.order_items(product_id);

CREATE INDEX idx_payments_order_id
    ON ecommerce.payments(order_id);

CREATE INDEX idx_payments_status
    ON ecommerce.payments(status);

-- =========================================
-- TABLE AND COLUMN COMMENTS
-- =========================================

COMMENT ON SCHEMA ecommerce IS
    'Synthetic e-commerce business data used by InsightAgent for analytical queries.';

COMMENT ON TABLE ecommerce.customers IS
    'Customer accounts and customer profile information.';

COMMENT ON TABLE ecommerce.categories IS
    'Product categories used to organize the product catalog.';

COMMENT ON TABLE ecommerce.products IS
    'Product catalog containing current product information and prices.';

COMMENT ON TABLE ecommerce.orders IS
    'Customer orders, their lifecycle status, and financial summaries.';

COMMENT ON TABLE ecommerce.order_items IS
    'Individual products purchased as part of customer orders, including historical selling prices.';

COMMENT ON TABLE ecommerce.payments IS
    'Payment attempts associated with orders, including failed attempts, successful payments, and aggregate refund amounts.';

COMMENT ON COLUMN ecommerce.orders.total_amount IS
    'Final order amount calculated as subtotal minus discount plus tax and shipping.';

COMMENT ON COLUMN ecommerce.order_items.unit_price IS
    'Historical selling price per product unit at the time of the order.';

COMMENT ON COLUMN ecommerce.payments.refunded_amount IS
    'Aggregate amount refunded from this successful payment. Cannot exceed the original payment amount.';
```

---

# 8. Important Integrity Rules

Some business constraints span multiple tables and cannot be enforced using ordinary PostgreSQL CHECK constraints.

These must be validated by the seed generator and application logic.

| Rule | Validation |
|---|---|
| Every order has at least one item | Check `order_items` for every order. |
| Every order has at least one payment | Check `payments` for every order. |
| Delivered orders have successful payments | Check payment status for delivered orders. |
| Order subtotal matches item values | Compare order subtotal with item gross totals. |
| Order discount matches item discounts | Compare order discount with item discounts. |
| Payment retries follow failed attempts | Check attempt numbers and chronological order. |
| At most two payment attempts per order in sample data | Validate payment counts. |
| Refunds never exceed successful payment amounts | Validate `refunded_amount` against `amount`. |
| Delivery timestamp follows shipment timestamp | Validate timestamp chronology. |
| All order items reference valid products | Enforced through foreign keys. |

Note: The DDL provides basic row-level constraints. The seed generator must perform the full cross-table validations before committing the generated dataset.

---

# 9. Sample Dataset Specification

The initial synthetic dataset must contain the following exact number of records.

| Entity | Record count |
|---|---:|
| Customers | 100 |
| Categories | 6 |
| Products | 30 |
| Orders | 300 |
| Order items | 750 |
| Payments | 330 |
| **Total** | **1,516** |

## 9.1 Date Range

January 1, 2025 – December 31, 2025.

Orders must be distributed across all 12 months.

## 9.2 Customer Distribution

| Customer type | Count |
|---|---:|
| Customers with no orders | 15 |
| Customers with exactly one order | 25 |
| Customers with multiple orders | 60 |
| **Total** | **100** |

The 300 orders must be distributed among the 85 purchasing customers.

## 9.3 Category and Product Distribution

- Six categories.
- Five products per category.
- Thirty products in total.

## 9.4 Order Status Distribution

| Status | Count |
|---|---:|
| Delivered | 210 |
| Cancelled | 30 |
| Pending | 15 |
| Confirmed | 15 |
| Processing | 15 |
| Shipped | 15 |
| **Total** | **300** |

## 9.5 Payment Distribution

- 300 initial payment attempts.
- 30 additional retry attempts.
- 330 payment records total.
- Exactly 30 orders have two attempts.
- The remaining 270 orders have one attempt.
- Each retry must follow a failed attempt.

Include successful, failed, and pending payment scenarios while ensuring every delivered order has at least one successful payment.

## 9.6 Refund Distribution

Include:

- Orders with no refunds.
- Orders with partial refunds.
- Orders with full refunds.

Refund amounts must remain within the original successful payment amounts.

The exact number of refunded orders is not fixed by the schema specification. The generator should produce a meaningful distribution while respecting all financial constraints.

## 9.7 Deterministic Generation

The dataset must be generated using a configurable fixed random seed.

The same seed must generate the same data and relationships.

---

# 10. Business Metadata Storage

Physical database information and business definitions have different responsibilities.

| Information | Source |
|---|---|
| Tables and columns | PostgreSQL system catalogs |
| Column data types | PostgreSQL system catalogs |
| Primary keys | PostgreSQL constraints |
| Foreign keys | PostgreSQL constraints |
| Table descriptions | PostgreSQL comments |
| Column descriptions | PostgreSQL comments |
| Business rules | Version-controlled YAML |
| Metric definitions | Version-controlled YAML |

Business metadata must not be treated as a replacement for the actual database schema.

The business rules and metric definitions must remain consistent with the definitions in Section 4.

---

# 11. Known Schema Limitations

The initial schema intentionally keeps the model simple.

1. No separate refund transaction table exists. Refunds are stored as aggregate amounts on payments.
2. No product-level refund allocation exists. Exact net product/category revenue after refunds cannot be derived without an additional allocation rule.
3. No inventory movement or stock history is modeled.
4. No shipping carrier or shipment tracking entity is modeled.
5. No separate customer addresses table exists.
6. No payment provider webhook history is modeled.
7. No historical product-price table exists; historical transaction prices are retained in order items.

These limitations are intentional for the initial analytical dataset.

Do not add new tables merely to address these limitations without an approved requirement.

---

# 12. Seed Generator Acceptance Criteria

A generated dataset is valid only when all of the following are satisfied:

- [ ] Exactly 100 customers.
- [ ] Exactly 6 categories.
- [ ] Exactly 30 products.
- [ ] Exactly 300 orders.
- [ ] Exactly 750 order items.
- [ ] Exactly 330 payments.
- [ ] Correct customer order distribution.
- [ ] Correct order status distribution.
- [ ] Exactly 30 orders have payment retries.
- [ ] Every order has at least one item.
- [ ] Every order has at least one payment attempt.
- [ ] Every delivered order has a successful payment.
- [ ] All foreign-key relationships are valid.
- [ ] All financial calculations are consistent.
- [ ] Refund amounts do not exceed successful payment amounts.
- [ ] All dates fall within the intended dataset period and lifecycle chronology is valid.
- [ ] Generation is deterministic for a fixed seed.
- [ ] The generator does not modify the application schema.

---

# 13. Final Design Summary

The initial e-commerce database consists of six tables:

1. `customers`
2. `categories`
3. `products`
4. `orders`
5. `order_items`
6. `payments`

The design prioritizes:

- Simple relational structure.
- Realistic business scenarios.
- Referential integrity.
- Historical transaction accuracy.
- Consistent financial calculations.
- Support for natural-language business analysis.
- Dynamic schema discovery.
- Minimal unnecessary complexity.

This schema is the baseline for generating the InsightAgent synthetic e-commerce dataset.