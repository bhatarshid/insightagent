import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listMigrationFiles } from "../../../database/scripts/migrate.js";

const migrationsDir = path.resolve(
  process.cwd(),
  "database",
  "migrations",
  "app"
);

const EXPECTED_APP_TABLES = [
  "app.tenants",
  "app.users",
  "app.conversations",
  "app.messages",
  "app.agent_runs",
  "app.agent_decisions",
  "app.tool_executions",
  "app.evidence",
  "app.findings",
  "app.finding_evidence",
];

describe("app database migrations", () => {
  it("lists SQL migration files in execution order", async () => {
    const files = await listMigrationFiles(migrationsDir);

    expect(files).toEqual([
      "001_create_app_schema.sql",
      "002_create_application_tables.sql",
      "003_configure_database_roles.sql",
    ]);
  });

  it("defines all ten approved application tables without recreating ecommerce tables", async () => {
    const ddl = await readFile(
      path.join(migrationsDir, "002_create_application_tables.sql"),
      "utf8"
    );

    for (const table of EXPECTED_APP_TABLES) {
      expect(ddl).toContain(`CREATE TABLE ${table}`);
    }

    expect(ddl).not.toMatch(/CREATE TABLE\s+ecommerce\./i);
    expect(ddl).not.toMatch(/DROP TABLE\s+ecommerce\./i);
  });

  it("configures least-privilege roles without hardcoded passwords", async () => {
    const roleSql = await readFile(
      path.join(migrationsDir, "003_configure_database_roles.sql"),
      "utf8"
    );

    expect(roleSql).toContain("CREATE ROLE app_user NOLOGIN");
    expect(roleSql).toContain("CREATE ROLE agent_reader NOLOGIN");
    expect(roleSql).toContain(
      "ALTER ROLE agent_reader SET default_transaction_read_only = on"
    );
    expect(roleSql).toContain("REVOKE ALL ON SCHEMA app FROM agent_reader");
    expect(roleSql).not.toMatch(/CREATE ROLE\s+\w+\s+.*PASSWORD\s+'/i);
  });
});
