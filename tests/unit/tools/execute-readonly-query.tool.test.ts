import { describe, expect, it, vi } from "vitest";
import type { QueryExecutor } from "../../../src/infrastructure/database/database.types.js";
import { SqlValidatorService } from "../../../src/services/sql-validator.service.js";
import { createExecuteReadonlyQueryTool } from "../../../src/tools/database/execute-readonly-query.tool.js";

function createMockAnalyticsDb(queryImpl: ReturnType<typeof vi.fn>): QueryExecutor {
  return { query: queryImpl } as unknown as QueryExecutor;
}

describe("execute_readonly_query tool", () => {
  const sqlValidator = new SqlValidatorService();

  it("validates and executes a safe analytical query with bounded LIMIT", async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{ net_revenue: "1250.50" }],
      rowCount: 1,
    });

    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
      maxRows: 50,
    });

    const result = await tool.execute({
      sql: "SELECT SUM(total_amount) AS net_revenue FROM ecommerce.orders WHERE status = 'delivered';",
    });

    expect(query).toHaveBeenCalledWith(
      "SELECT * FROM (SELECT SUM(total_amount) AS net_revenue FROM ecommerce.orders WHERE status = 'delivered') AS insight_query LIMIT $1",
      [51]
    );
    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data).toEqual({
        columns: ["net_revenue"],
        rows: [{ net_revenue: "1250.50" }],
        rowCount: 1,
        truncated: false,
        referencedTables: ["ecommerce.orders"],
      });
    }
  });

  it("handles empty results cleanly", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
    });

    const result = await tool.execute({
      sql: "SELECT id FROM ecommerce.orders WHERE status = 'delivered'",
    });

    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data.columns).toEqual([]);
      expect(result.data.rows).toEqual([]);
      expect(result.data.rowCount).toBe(0);
      expect(result.data.truncated).toBe(false);
    }
  });

  it("marks results as truncated when row limit is exceeded", async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{ id: 1 }, { id: 2 }, { id: 3 }],
      rowCount: 3,
    });

    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
      maxRows: 2,
    });

    const result = await tool.execute({
      sql: "SELECT id FROM ecommerce.orders",
    });

    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data.rows).toEqual([{ id: 1 }, { id: 2 }]);
      expect(result.data.rowCount).toBe(2);
      expect(result.data.truncated).toBe(true);
      expect(result.data.truncationReason).toBe("row_limit");
    }
  });

  it("marks results as truncated when payload byte limit is exceeded", async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        { id: 1, text: "a".repeat(80) },
        { id: 2, text: "b".repeat(80) },
      ],
      rowCount: 2,
    });

    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
      maxRows: 10,
      maxPayloadBytes: 120,
    });

    const result = await tool.execute({
      sql: "SELECT id, name FROM ecommerce.products",
    });

    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data.rows).toHaveLength(1);
      expect(result.data.truncated).toBe(true);
      expect(result.data.truncationReason).toBe("payload_limit");
    }
  });

  it("rejects unsafe SQL before calling the database", async () => {
    const query = vi.fn();
    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
    });

    const result = await tool.execute({
      sql: "DELETE FROM ecommerce.orders",
    });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.errorCode).toBe("DISALLOWED_STATEMENT");
    }
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects invalid tool arguments", async () => {
    const query = vi.fn();
    const tool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(query),
      sqlValidator,
    });

    const result = await tool.execute({ sql: "   ", extra: true });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.errorCode).toBe("INVALID_TOOL_ARGUMENTS");
    }
    expect(query).not.toHaveBeenCalled();
  });

  it("sanitizes PostgreSQL timeout and permission errors", async () => {
    const timeoutQuery = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("canceling statement due to statement timeout"), {
        code: "57014",
      })
    );
    const timeoutTool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(timeoutQuery),
      sqlValidator,
    });

    const timeoutResult = await timeoutTool.execute({
      sql: "SELECT id FROM ecommerce.orders",
    });
    expect(timeoutResult).toMatchObject({
      status: "error",
      errorCode: "QUERY_TIMEOUT",
      retryable: true,
    });

    const permQuery = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("permission denied for relation secrets"), {
        code: "42501",
      })
    );
    const permTool = createExecuteReadonlyQueryTool({
      analyticsDb: createMockAnalyticsDb(permQuery),
      sqlValidator,
    });

    const permResult = await permTool.execute({
      sql: "SELECT id FROM ecommerce.orders",
    });
    expect(permResult).toMatchObject({
      status: "error",
      errorCode: "PERMISSION_DENIED",
      retryable: false,
    });
    if (permResult.status === "error") {
      expect(permResult.errorMessage).not.toContain("secrets");
    }
  });
});
