import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import {
  AnalyticsDatabase,
  buildAnalyticsPoolOptions,
} from "../../../src/infrastructure/database/analytics-database.js";
import { createLogger } from "../../../src/infrastructure/logging/logger.js";

const testLogger = createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" });

describe("AnalyticsDatabase", () => {
  it("configures read-only transactions and ecommerce search_path by default", () => {
    const options = buildAnalyticsPoolOptions({
      connectionString: "postgresql://agent_reader:pass@localhost/insightagent",
      max: 5,
      statementTimeoutMillis: 3000,
    });

    expect(options.max).toBe(5);
    expect(options.statement_timeout).toBe(3000);
    expect(options.options).toContain("default_transaction_read_only=on");
    expect(options.options).toContain("search_path=ecommerce");
    expect(options.options).toContain("timezone=UTC");
  });

  it("executes parameterized queries and closes cleanly", async () => {
    const pool = {
      query: vi.fn().mockResolvedValueOnce({
        rows: [{ count: "42" }],
        rowCount: 1,
      }),
      end: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
    } as unknown as Pool;

    const db = new AnalyticsDatabase(
      {
        connectionString:
          "postgresql://agent_reader:pass@localhost/insightagent",
      },
      testLogger,
      pool
    );

    const result = await db.query<{ count: string }>(
      "SELECT COUNT(*) FROM ecommerce.orders WHERE status = $1",
      ["delivered"]
    );

    expect(pool.query).toHaveBeenCalledWith(
      "SELECT COUNT(*) FROM ecommerce.orders WHERE status = $1",
      ["delivered"]
    );
    expect(result).toEqual({ rows: [{ count: "42" }], rowCount: 1 });

    await db.close();
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});
