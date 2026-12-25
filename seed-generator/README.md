# E-commerce Seed Data Generator

Standalone, deterministic TypeScript seed-data generator for the PostgreSQL `ecommerce` schema defined in `docs/database/e-commercee-database-design.md`.

- Uses `pg` with raw parameterized SQL (no ORM).
- Uses seeded Mulberry32 PRNG + seeded Faker.js (no unseeded `Math.random()`).
- Uses exact integer-cent arithmetic for all `NUMERIC(12,2)` monetary calculations.
- Runs full cross-table validation before opening any database connection.
- Never modifies the `app` schema, drops databases, or drops schemas.

---

## Requirements

- **Node.js** `>= 20.0.0` (tested on Node.js 22)
- **npm** `>= 9`
- An existing PostgreSQL database with the `ecommerce` schema and its 6 tables already created:
  - `ecommerce.customers`
  - `ecommerce.categories`
  - `ecommerce.products`
  - `ecommerce.orders`
  - `ecommerce.order_items`
  - `ecommerce.payments`

---

## Installation

From the **InsightAgent repository root**:

```bash
npm install
```

Copy the root example environment file and configure your PostgreSQL connection:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

> `seed-generator` shares the root `package.json`, `node_modules`, `.gitignore`, `tsconfig.json`, and `.env` with InsightAgent.

---

## Configuration

Configure via `.env` or environment variables:

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | *(unset)* | Optional full PostgreSQL connection string (overrides `PG*` vars). |
| `PGHOST` | `localhost` | PostgreSQL host. |
| `PGPORT` | `5432` | PostgreSQL port. |
| `PGDATABASE` | `insightagent` | PostgreSQL database name. |
| `PGUSER` | `postgres` | PostgreSQL role with INSERT (and DELETE for `--reset`) rights on `ecommerce`. |
| `PGPASSWORD` | *(unset)* | PostgreSQL password. |
| `PGSSL` | `false` | Set to `true` if SSL is required. |
| `TARGET_SCHEMA` | `ecommerce` | Target schema. Protected schemas (`app`, `public`, `pg_catalog`) are rejected. |
| `SEED` | `20250101` | Integer seed for deterministic generation. |
| `CURRENCY` | `USD` | 3-letter ISO currency label used consistently across the dataset. |
| `TAX_RATE_BPS` | `800` | Tax rate in basis points (`800` = `8.00%`). |
| `BATCH_SIZE` | `100` | Rows per batched parameterized `INSERT`. |
| `RESET_DATA` | `false` | Opt-in flag to clear existing rows from the 6 `ecommerce` tables before inserting. |

CLI flags override environment variables:

- `--seed <int>` (or `--seed=<int>`)
- `--currency <ISO>`
- `--tax-rate-bps <int>`
- `--schema <name>`
- `--batch-size <int>`
- `--dry-run` (generate and validate without connecting to PostgreSQL)
- `--reset` (opt-in destructive reset of the 6 `ecommerce` tables only)

---

## Execution

### 1. Initialize the `ecommerce` schema (one-time setup)

If the `ecommerce` schema and its 6 tables do not exist in your database yet, run the approved DDL script from [sql/schema.sql](sql/schema.sql):

```bash
npm run seed:init-schema
```

This creates the `ecommerce` schema, `pgcrypto` extension, all 6 tables, constraints, indexes, and comments inside a single transaction. If any of the 6 tables already exist, it aborts without modifying them.

### 2. Dry run (no database connection required)

Generate the dataset, run all validation checks, and print the summary without touching PostgreSQL:

```bash
npm run seed:dry-run
```

With a custom seed:

```bash
npm run seed:generate -- --dry-run --seed 42
```

### 3. Insert into PostgreSQL

```bash
npm run seed:generate
```

With a custom seed:

```bash
npm run seed:generate -- --seed 20250101
```

### 4. Opt-in reset mode (rerun safety)

By default, if **any** of the 6 target `ecommerce` tables already contain rows, the script **aborts** before making any changes to prevent accidental duplicates.

To explicitly clear existing seed data and re-insert within a single transaction:

```bash
npm run seed:reset
```

Or equivalently:

```bash
RESET_DATA=true npm run seed:generate
```

**What `--reset` deletes (and only what it deletes):**
Inside a single transaction, it runs `DELETE FROM` in reverse foreign-key order on:
1. `ecommerce.payments`
2. `ecommerce.order_items`
3. `ecommerce.orders`
4. `ecommerce.products`
5. `ecommerce.categories`
6. `ecommerce.customers`

It **never** drops the database, **never** drops schemas, and **never** modifies `app` or any other table. If any insert fails, the entire transaction (including the deletes) is rolled back.

---

## Expected Dataset Counts

| Table | Exact Rows |
|---|---:|
| `ecommerce.customers` | 100 |
| `ecommerce.categories` | 6 |
| `ecommerce.products` | 30 |
| `ecommerce.orders` | 300 |
| `ecommerce.order_items` | 750 |
| `ecommerce.payments` | 330 |
| **Total** | **1,516** |

Key distributions enforced:

- **Customers:** 15 with 0 orders, 25 with 1 order, 60 with multiple (2+) orders.
- **Categories & Products:** 6 categories, 5 products per category (including active, inactive, discontinued, and never-purchased products).
- **Orders (Jan 1 – Dec 31, 2025):** 210 delivered, 30 cancelled, 15 pending, 15 confirmed, 15 processing, 15 shipped — distributed across all 12 months.
- **Order items:** 750 items across all 300 orders (at least 1 per order; most have 2–3), preserving historical `unit_price`.
- **Payments:** 300 initial attempts + 30 retry attempts = 330 total (exactly 30 orders with 2 attempts; 270 with 1 attempt; every retry follows a failed attempt).
- **Refunds:** Includes no-refund, partial-refund, and full-refund scenarios stored on `payments.refunded_amount` (only on `succeeded` payments, never exceeding `amount`).

---

## Validation

Before opening a database connection, `src/validation/validateDataset.ts` verifies:

- Exact record counts for all 6 tables (totaling 1,516).
- Unique primary keys, emails, category names, SKUs, order numbers, and transaction references.
- Customer order distribution (15 / 25 / 60).
- Category product distribution (5 per category).
- Order status distribution and coverage of all 12 months of 2025.
- Chronological order lifecycle timestamps (`ordered_at <= confirmed_at <= shipped_at <= delivered_at`, cancelled orders have `cancelled_at` and no `delivered_at` or `shipped_at`).
- All timestamps strictly within `2025-01-01T00:00:00.000Z` – `2025-12-31T23:59:59.000Z`.
- Exact integer-cent financial reconciliation for `order_items.line_total`, `orders.subtotal`, `orders.discount_amount`, `orders.total_amount`, and `payments.amount`.
- Payment attempt rules (1–2 attempts per order, exactly 30 retries, retries follow failed attempts, delivered orders have a succeeded payment).
- Refund rules (only on `succeeded` payments, `0 <= refunded_amount <= amount`).
- Revenue (`delivered order totals - refunds`) and active customers (customers with `>= 1` delivered order).

If any validation check fails, the script prints the errors and exits with code `1` without inserting any data.

---

## Known Schema Limitation

- The provided `ecommerce` schema does **not** include a separate `refunds` table or a `refunded_at` column on `ecommerce.payments`. Refunds are represented solely as aggregate `payments.refunded_amount`.
- To respect the schema without modifying it, refunded payments set `payments.updated_at` to a chronologically valid timestamp after `succeeded_at` (and after `delivered_at` / `cancelled_at` when present), clamped within 2025.

---

## Testing & Type Checking

All tests run locally with no PostgreSQL connection required:

```bash
npm test
npm run typecheck
npm run build
```

---

## Troubleshooting

- **`Target schema "ecommerce" already contains data`**  
  Rerun safety prevented duplicate inserts. If you intentionally want to wipe the 6 `ecommerce` tables and re-seed, run `npm run generate:reset`.
- **`Missing expected table(s) in schema "ecommerce"`**  
  Ensure the approved DDL from `docs/database/e-commercee-database-design.md` has been applied to your database first.
- **`Refusing to target reserved or application schema "app"`**  
  Verify `TARGET_SCHEMA` is set to `ecommerce` (not `app`, `public`, or `pg_catalog`).
- **Connection / authentication errors (`ECONNREFUSED`, `28P01`)**  
  Check PostgreSQL is running and verify `DATABASE_URL` or `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `PGSSL` in `.env`.
