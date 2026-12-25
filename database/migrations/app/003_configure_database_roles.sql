-- Migration 003: Configure database roles and least-privilege permissions
-- Passwords are NEVER stored in migrations.
-- After running this migration, enable login and assign passwords externally:
--   ALTER ROLE app_user WITH LOGIN PASSWORD '<strong-password>';
--   ALTER ROLE agent_reader WITH LOGIN PASSWORD '<strong-password>';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agent_reader') THEN
        CREATE ROLE agent_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
END
$$;

-- =========================================
-- app_user: read/write on app schema only
-- =========================================

REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO app_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA app
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

ALTER ROLE app_user SET search_path = app;

-- Ensure app_user has no access to ecommerce schema tables
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.schemata WHERE schema_name = 'ecommerce'
    ) THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA ecommerce FROM app_user;
        REVOKE ALL ON SCHEMA ecommerce FROM app_user;
    END IF;
END
$$;

-- =========================================
-- agent_reader: read-only on permitted ecommerce tables only
-- =========================================

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM agent_reader;
REVOKE ALL ON SCHEMA app FROM agent_reader;

ALTER ROLE agent_reader SET default_transaction_read_only = on;
ALTER ROLE agent_reader SET search_path = ecommerce;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.schemata WHERE schema_name = 'ecommerce'
    ) THEN
        REVOKE ALL ON SCHEMA ecommerce FROM PUBLIC;
        GRANT USAGE ON SCHEMA ecommerce TO agent_reader;
        REVOKE ALL ON ALL TABLES IN SCHEMA ecommerce FROM agent_reader;

        GRANT SELECT ON TABLE
            ecommerce.customers,
            ecommerce.categories,
            ecommerce.products,
            ecommerce.orders,
            ecommerce.order_items,
            ecommerce.payments
        TO agent_reader;
    END IF;
END
$$;
