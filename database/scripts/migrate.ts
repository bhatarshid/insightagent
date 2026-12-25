import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.resolve(
  __dirname,
  "..",
  "migrations",
  "app"
);

function createPoolConfig(): pg.PoolConfig {
  const connectionString =
    process.env.DATABASE_URL || process.env.MIGRATION_DATABASE_URL;

  if (connectionString) {
    return {
      connectionString,
      ssl:
        process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
    };
  }

  return {
    host: process.env.PGHOST || "localhost",
    port: Number(process.env.PGPORT || "5432"),
    database: process.env.PGDATABASE || "insightagent",
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD,
    ssl:
      process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined,
  };
}

export async function listMigrationFiles(
  migrationsDir: string = DEFAULT_MIGRATIONS_DIR
): Promise<string[]> {
  const entries = await readdir(migrationsDir);
  return entries.filter((name) => name.endsWith(".sql")).sort();
}

export async function runMigrations(
  migrationsDir: string = DEFAULT_MIGRATIONS_DIR
): Promise<void> {
  const pool = new pg.Pool(createPoolConfig());
  const client = await pool.connect();

  try {
    await client.query("CREATE SCHEMA IF NOT EXISTS app");
    await client.query(`
      CREATE TABLE IF NOT EXISTS app.schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const appliedResult = await client.query<{ filename: string }>(
      "SELECT filename FROM app.schema_migrations ORDER BY filename"
    );
    const applied = new Set(appliedResult.rows.map((row) => row.filename));

    const files = await listMigrationFiles(migrationsDir);
    const pending = files.filter((file) => !applied.has(file));

    if (pending.length === 0) {
      console.log("No pending migrations.");
      return;
    }

    for (const file of pending) {
      const fullPath = path.join(migrationsDir, file);
      const sql = await readFile(fullPath, "utf8");

      console.log(`Applying migration: ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO app.schema_migrations (filename) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    console.log(`Applied ${pending.length} migration(s).`);
  } finally {
    client.release();
    await pool.end();
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  runMigrations().catch((error: unknown) => {
    console.error(
      "Migration failed:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
