import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { AppDatabase } from "../../../src/infrastructure/database/app-database.js";
import { createLogger } from "../../../src/infrastructure/logging/logger.js";

const testLogger = createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" });

function createMockPool() {
  const clientQuery = vi.fn();
  const clientRelease = vi.fn();
  const mockClient = {
    query: clientQuery,
    release: clientRelease,
  } as unknown as PoolClient;

  const pool = {
    query: vi.fn(),
    connect: vi.fn().mockResolvedValue(mockClient),
    end: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
  } as unknown as Pool;

  return { pool, clientQuery, clientRelease };
}

describe("AppDatabase", () => {
  it("executes parameterized queries and returns normalized result", async () => {
    const { pool } = createMockPool();
    vi.mocked(pool.query).mockResolvedValueOnce({
      rows: [{ id: "1" }],
      rowCount: 1,
    } as never);

    const db = new AppDatabase(
      { connectionString: "postgresql://app_user:pass@localhost/insightagent" },
      testLogger,
      pool
    );

    const result = await db.query<{ id: string }>(
      "SELECT id FROM app.tenants WHERE id = $1",
      ["1"]
    );

    expect(pool.query).toHaveBeenCalledWith(
      "SELECT id FROM app.tenants WHERE id = $1",
      ["1"]
    );
    expect(result).toEqual({ rows: [{ id: "1" }], rowCount: 1 });
  });

  it("commits and releases client when transaction succeeds", async () => {
    const { pool, clientQuery, clientRelease } = createMockPool();
    clientQuery.mockResolvedValue({ rows: [{ ok: true }], rowCount: 1 });

    const db = new AppDatabase(
      { connectionString: "postgresql://app_user:pass@localhost/insightagent" },
      testLogger,
      pool
    );

    const value = await db.withTransaction(async (tx) => {
      const res = await tx.query("INSERT INTO app.tenants (name) VALUES ($1)", [
        "Acme",
      ]);
      return res.rowCount;
    });

    expect(value).toBe(1);
    expect(clientQuery).toHaveBeenNthCalledWith(1, "BEGIN");
    expect(clientQuery).toHaveBeenNthCalledWith(
      2,
      "INSERT INTO app.tenants (name) VALUES ($1)",
      ["Acme"]
    );
    expect(clientQuery).toHaveBeenNthCalledWith(3, "COMMIT");
    expect(clientRelease).toHaveBeenCalledTimes(1);
  });

  it("rolls back and releases client when transaction throws", async () => {
    const { pool, clientQuery, clientRelease } = createMockPool();
    clientQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const db = new AppDatabase(
      { connectionString: "postgresql://app_user:pass@localhost/insightagent" },
      testLogger,
      pool
    );

    await expect(
      db.withTransaction(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    expect(clientQuery).toHaveBeenCalledWith("BEGIN");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(clientRelease).toHaveBeenCalledTimes(1);
  });

  it("pings and closes the underlying pool", async () => {
    const { pool } = createMockPool();
    vi.mocked(pool.query).mockResolvedValueOnce({
      rows: [{ "?column?": 1 }],
      rowCount: 1,
    } as never);

    const db = new AppDatabase(
      { connectionString: "postgresql://app_user:pass@localhost/insightagent" },
      testLogger,
      pool
    );

    expect(await db.ping()).toBe(true);
    await db.close();
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});
