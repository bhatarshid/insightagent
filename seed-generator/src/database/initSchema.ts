import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDatabaseConfig } from "../config.js";
import { createPool } from "./client.js";

const EXPECTED_TABLES = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "payments",
] as const;

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const schemaSqlPath = path.resolve(currentDir, "../../sql/schema.sql");

async function main(): Promise<void> {
  const dbConfig = loadDatabaseConfig();
  const pool = createPool(dbConfig);

  const client = await pool.connect();
  try {
    const existing = await client.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'ecommerce'
         AND table_type = 'BASE TABLE'
         AND table_name = ANY($1::text[])
       ORDER BY table_name`,
      [[...EXPECTED_TABLES]],
    );

    if (existing.rows.length > 0) {
      const names = existing.rows.map((r) => r.table_name).join(", ");
      throw new Error(
        `Schema "ecommerce" already has existing table(s): ${names}. ` +
          `Aborting without modifying existing tables.`,
      );
    }

    const ddl = await readFile(schemaSqlPath, "utf8");

    console.log(`Applying approved DDL from ${schemaSqlPath}...`);
    await client.query("BEGIN");
    await client.query(ddl);
    await client.query("COMMIT");

    console.log('Schema "ecommerce" created successfully with all 6 tables, indexes, and comments.');
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // Preserve original error
    });
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError: ${message}`);
  process.exitCode = 1;
});
