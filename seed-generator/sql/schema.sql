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
