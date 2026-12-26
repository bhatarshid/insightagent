import { describe, expect, it, vi } from "vitest";
import { createAgentGraph } from "../../../src/agent/graph/agent-graph.js";
import { createInitialAgentState } from "../../../src/agent/state/agent-state.js";
import type { ExecutionContext } from "../../../src/common/types/execution-context.js";
import type { LLMProvider } from "../../../src/infrastructure/llm/llm.types.js";

const baseContext: ExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  maxAgentSteps: 5,
  maxDatabaseQueries: 3,
  deadlineAt: 100_000,
};

describe("createAgentGraph", () => {
  it("runs a dynamic multi-step investigation: schema -> query -> final_answer", async () => {
    const generateDecision = vi
      .fn()
      .mockResolvedValueOnce({
        decision: {
          action: "tool_call",
          toolCalls: [{ toolName: "get_database_schema", arguments: {} }],
        },
        model: "mock",
      })
      .mockResolvedValueOnce({
        decision: {
          action: "tool_call",
          toolCalls: [
            {
              toolName: "execute_readonly_query",
              arguments: {
                sql: "SELECT COUNT(*) AS active_customers FROM ecommerce.orders WHERE status = 'delivered'",
              },
            },
          ],
        },
        model: "mock",
      })
      .mockResolvedValueOnce({
        decision: { action: "final_answer" },
        model: "mock",
      });

    const llmProvider: LLMProvider = {
      providerName: "mock",
      generateDecision,
    };

    const getDatabaseSchema = vi.fn().mockResolvedValueOnce({
      status: "success" as const,
      toolName: "get_database_schema" as const,
      data: {
        schema: "ecommerce" as const,
        mode: "overview" as const,
        tables: [
          { schema: "ecommerce", name: "orders", description: "Orders" },
        ],
      },
      durationMs: 4,
    });

    const executeReadonlyQuery = vi.fn().mockResolvedValueOnce({
      status: "success" as const,
      toolName: "execute_readonly_query" as const,
      data: {
        columns: ["active_customers"],
        rows: [{ active_customers: "120" }],
        rowCount: 1,
        truncated: false,
        referencedTables: ["ecommerce.orders"],
      },
      durationMs: 11,
    });

    const graph = createAgentGraph({
      llmProvider,
      tools: {
        getDatabaseSchema: { execute: getDatabaseSchema },
        executeReadonlyQuery: { execute: executeReadonlyQuery },
      },
      executionContext: baseContext,
      now: () => 1_000,
    });

    const finalState = await graph.invoke(
      createInitialAgentState("How many active customers do we have?")
    );

    expect(generateDecision).toHaveBeenCalledTimes(3);
    expect(getDatabaseSchema).toHaveBeenCalledTimes(1);
    expect(executeReadonlyQuery).toHaveBeenCalledTimes(1);
    expect(finalState.currentStep).toBe(3);
    expect(finalState.queryCount).toBe(1);
    expect(finalState.evidence).toHaveLength(2);
    expect(finalState.executedQueries).toHaveLength(1);
    expect(finalState.currentDecision).toEqual({ action: "final_answer" });
  });

  it("allows replanning after a recoverable tool error", async () => {
    const generateDecision = vi
      .fn()
      .mockResolvedValueOnce({
        decision: {
          action: "tool_call",
          toolCalls: [
            {
              toolName: "execute_readonly_query",
              arguments: { sql: "SELECT bad_col FROM ecommerce.orders" },
            },
          ],
        },
        model: "mock",
      })
      .mockResolvedValueOnce({
        decision: {
          action: "tool_call",
          toolCalls: [
            { toolName: "get_database_schema", arguments: { tables: ["orders"] } },
          ],
        },
        model: "mock",
      })
      .mockResolvedValueOnce({
        decision: { action: "final_answer" },
        model: "mock",
      });

    const executeReadonlyQuery = vi.fn().mockResolvedValueOnce({
      status: "error" as const,
      toolName: "execute_readonly_query" as const,
      errorCode: "QUERY_EXECUTION_ERROR",
      errorMessage: "Invalid column",
      retryable: true,
      durationMs: 3,
    });

    const getDatabaseSchema = vi.fn().mockResolvedValueOnce({
      status: "success" as const,
      toolName: "get_database_schema" as const,
      data: { schema: "ecommerce" as const, mode: "detail" as const, tables: [] },
      durationMs: 5,
    });

    const graph = createAgentGraph({
      llmProvider: { providerName: "mock", generateDecision },
      tools: {
        getDatabaseSchema: { execute: getDatabaseSchema },
        executeReadonlyQuery: { execute: executeReadonlyQuery },
      },
      executionContext: baseContext,
      now: () => 1_000,
    });

    const finalState = await graph.invoke(
      createInitialAgentState("Check orders")
    );

    expect(finalState.toolResults).toHaveLength(2);
    expect(finalState.toolResults[0]?.status).toBe("error");
    expect(finalState.toolResults[1]?.status).toBe("success");
    expect(finalState.investigationSummary).toContain("failed (QUERY_EXECUTION_ERROR)");
  });

  it("exits immediately on clarification without running any tools", async () => {
    const getDatabaseSchema = vi.fn();
    const executeReadonlyQuery = vi.fn();

    const graph = createAgentGraph({
      llmProvider: {
        providerName: "mock",
        generateDecision: vi.fn().mockResolvedValueOnce({
          decision: {
            action: "clarification",
            question: "Which date range do you want?",
            reason: "Date range was not specified",
          },
          model: "mock",
        }),
      },
      tools: {
        getDatabaseSchema: { execute: getDatabaseSchema },
        executeReadonlyQuery: { execute: executeReadonlyQuery },
      },
      executionContext: baseContext,
      now: () => 1_000,
    });

    const finalState = await graph.invoke(
      createInitialAgentState("Show me revenue")
    );

    expect(finalState.status).toBe("needs_clarification");
    expect(finalState.clarificationRequest?.question).toBe(
      "Which date range do you want?"
    );
    expect(getDatabaseSchema).not.toHaveBeenCalled();
    expect(executeReadonlyQuery).not.toHaveBeenCalled();
  });

  it("stops safely and preserves collected evidence when query budget is exhausted", async () => {
    const generateDecision = vi.fn().mockResolvedValue({
      decision: {
        action: "tool_call",
        toolCalls: [
          {
            toolName: "execute_readonly_query",
            arguments: { sql: "SELECT COUNT(*) FROM ecommerce.orders" },
          },
        ],
      },
      model: "mock",
    });

    const executeReadonlyQuery = vi.fn().mockResolvedValue({
      status: "success" as const,
      toolName: "execute_readonly_query" as const,
      data: {
        columns: ["count"],
        rows: [{ count: "10" }],
        rowCount: 1,
        truncated: false,
        referencedTables: ["ecommerce.orders"],
      },
      durationMs: 5,
    });

    const graph = createAgentGraph({
      llmProvider: { providerName: "mock", generateDecision },
      tools: {
        getDatabaseSchema: { execute: vi.fn() },
        executeReadonlyQuery: { execute: executeReadonlyQuery },
      },
      executionContext: { ...baseContext, maxDatabaseQueries: 1 },
      now: () => 1_000,
    });

    const finalState = await graph.invoke(
      createInitialAgentState("Keep querying forever")
    );

    expect(executeReadonlyQuery).toHaveBeenCalledTimes(1);
    expect(finalState.status).toBe("stopped");
    expect(finalState.stopReason).toBe("Maximum database queries reached");
    expect(finalState.evidence).toHaveLength(1);
  });
});
