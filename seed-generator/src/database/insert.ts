import type pg from "pg";
import type { GeneratedDataset } from "../types.js";

const TABLES_DEPENDENCY_ORDER = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "payments",
] as const;

const TABLES_DELETE_ORDER = [...TABLES_DEPENDENCY_ORDER].reverse();

function quoteIdent(identifier: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(identifier)) {
    throw new Error(`Unsafe SQL identifier: "${identifier}".`);
  }
  return `"${identifier}"`;
}

function qualifiedTable(schema: string, table: string): string {
  return `${quoteIdent(schema)}.${quoteIdent(table)}`;
}

async function verifyTargetTablesExist(client: pg.PoolClient, schema: string): Promise<void> {
  const result = await client.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1
       AND table_type = 'BASE TABLE'
       AND table_name = ANY($2::text[])`,
    [schema, [...TABLES_DEPENDENCY_ORDER]],
  );

  const existing = new Set(result.rows.map((row) => row.table_name));
  const missing = TABLES_DEPENDENCY_ORDER.filter((t) => !existing.has(t));
  if (missing.length > 0) {
    throw new Error(
      `Missing expected table(s) in schema "${schema}": ${missing.join(", ")}. ` +
        `Create the ecommerce schema using the approved DDL before running this seed generator.`,
    );
  }
}

async function getExistingRowCounts(
  client: pg.PoolClient,
  schema: string,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of TABLES_DEPENDENCY_ORDER) {
    const res = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ${qualifiedTable(schema, table)}`,
    );
    counts[table] = Number.parseInt(res.rows[0]?.count ?? "0", 10);
  }
  return counts;
}

async function batchInsert<T>(
  client: pg.PoolClient,
  schema: string,
  table: string,
  columns: readonly string[],
  rows: readonly T[],
  mapRow: (row: T) => unknown[],
  batchSize: number,
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const colList = columns.map(quoteIdent).join(", ");
  const target = qualifiedTable(schema, table);

  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const slice = rows.slice(offset, offset + batchSize);
    const params: unknown[] = [];
    const valueTuples: string[] = [];

    for (const row of slice) {
      const values = mapRow(row);
      const placeholders = values.map((val) => {
        params.push(val);
        return `$${params.length}`;
      });
      valueTuples.push(`(${placeholders.join(", ")})`);
    }

    const sql = `INSERT INTO ${target} (${colList}) VALUES ${valueTuples.join(", ")}`;
    await client.query(sql, params);
  }
}

export interface InsertOptions {
  targetSchema: string;
  batchSize: number;
  resetData: boolean;
}

export interface InsertResult {
  insertedCounts: Record<string, number>;
  resetPerformed: boolean;
}

/**
 * Inserts the validated dataset inside a single PostgreSQL transaction.
 * - Never drops databases, schemas, or modifies unrelated tables (such as `app`).
 * - Refuses to insert into non-empty ecommerce tables unless resetData is explicitly true.
 * - Rolls back completely on any error.
 */
export async function insertDataset(
  pool: pg.Pool,
  dataset: GeneratedDataset,
  options: InsertOptions,
): Promise<InsertResult> {
  const { targetSchema, batchSize, resetData } = options;

  if (targetSchema === "app" || targetSchema === "public" || targetSchema === "pg_catalog") {
    throw new Error(`Refusing to modify protected schema "${targetSchema}".`);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await verifyTargetTablesExist(client, targetSchema);
    const existingCounts = await getExistingRowCounts(client, targetSchema);
    const nonEmptyTables = Object.entries(existingCounts)
      .filter(([, count]) => count > 0)
      .map(([table, count]) => `${table} (${count})`);

    if (nonEmptyTables.length > 0 && !resetData) {
      throw new Error(
        `Target schema "${targetSchema}" already contains data: ${nonEmptyTables.join(", ")}. ` +
          `Aborting to prevent duplicate seed data. Pass --reset or set RESET_DATA=true to explicitly clear the 6 ${targetSchema} tables before seeding.`,
      );
    }

    let resetPerformed = false;
    if (resetData && nonEmptyTables.length > 0) {
      // Delete only rows from the 6 ecommerce tables in reverse FK dependency order.
      for (const table of TABLES_DELETE_ORDER) {
        await client.query(`DELETE FROM ${qualifiedTable(targetSchema, table)}`);
      }
      resetPerformed = true;
    }

    // 1. Customers
    await batchInsert(
      client,
      targetSchema,
      "customers",
      ["id", "first_name", "last_name", "email", "phone", "status", "created_at", "updated_at"],
      dataset.customers,
      (c) => [c.id, c.first_name, c.last_name, c.email, c.phone, c.status, c.created_at, c.updated_at],
      batchSize,
    );

    // 2. Categories
    await batchInsert(
      client,
      targetSchema,
      "categories",
      ["id", "name", "description", "created_at", "updated_at"],
      dataset.categories,
      (cat) => [cat.id, cat.name, cat.description, cat.created_at, cat.updated_at],
      batchSize,
    );

    // 3. Products
    await batchInsert(
      client,
      targetSchema,
      "products",
      ["id", "category_id", "name", "sku", "description", "price", "status", "created_at", "updated_at"],
      dataset.products,
      (p) => [
        p.id,
        p.category_id,
        p.name,
        p.sku,
        p.description,
        p.price,
        p.status,
        p.created_at,
        p.updated_at,
      ],
      batchSize,
    );

    // 4. Orders
    await batchInsert(
      client,
      targetSchema,
      "orders",
      [
        "id",
        "customer_id",
        "order_number",
        "status",
        "subtotal",
        "discount_amount",
        "tax_amount",
        "shipping_amount",
        "total_amount",
        "ordered_at",
        "confirmed_at",
        "shipped_at",
        "delivered_at",
        "cancelled_at",
        "created_at",
        "updated_at",
      ],
      dataset.orders,
      (o) => [
        o.id,
        o.customer_id,
        o.order_number,
        o.status,
        o.subtotal,
        o.discount_amount,
        o.tax_amount,
        o.shipping_amount,
        o.total_amount,
        o.ordered_at,
        o.confirmed_at,
        o.shipped_at,
        o.delivered_at,
        o.cancelled_at,
        o.created_at,
        o.updated_at,
      ],
      batchSize,
    );

    // 5. Order Items
    await batchInsert(
      client,
      targetSchema,
      "order_items",
      [
        "id",
        "order_id",
        "product_id",
        "quantity",
        "unit_price",
        "discount_amount",
        "line_total",
        "created_at",
        "updated_at",
      ],
      dataset.orderItems,
      (i) => [
        i.id,
        i.order_id,
        i.product_id,
        i.quantity,
        i.unit_price,
        i.discount_amount,
        i.line_total,
        i.created_at,
        i.updated_at,
      ],
      batchSize,
    );

    // 6. Payments
    await batchInsert(
      client,
      targetSchema,
      "payments",
      [
        "id",
        "order_id",
        "transaction_reference",
        "attempt_number",
        "payment_method",
        "status",
        "amount",
        "refunded_amount",
        "attempted_at",
        "succeeded_at",
        "created_at",
        "updated_at",
      ],
      dataset.payments,
      (p) => [
        p.id,
        p.order_id,
        p.transaction_reference,
        p.attempt_number,
        p.payment_method,
        p.status,
        p.amount,
        p.refunded_amount,
        p.attempted_at,
        p.succeeded_at,
        p.created_at,
        p.updated_at,
      ],
      batchSize,
    );

    await client.query("COMMIT");

    return {
      insertedCounts: {
        customers: dataset.customers.length,
        categories: dataset.categories.length,
        products: dataset.products.length,
        orders: dataset.orders.length,
        order_items: dataset.orderItems.length,
        payments: dataset.payments.length,
      },
      resetPerformed,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // Ignore rollback errors so the original failure is preserved.
    });
    throw error;
  } finally {
    client.release();
  }
}
