import { describe, expect, it, vi } from "vitest";
import { createAgentNodes } from "../../../src/agent/nodes/agent-nodes.js";
import { createInitialAgentState } from "../../../src/agent/state/agent-state.js";
import type { ExecutionContext } from "../../../src/common/types/execution-context.js";
import { LlmProviderError } from "../../../src/infrastructure/llm/llm-errors.js";
import type { LLMProvider } from "../../../src/infrastructure/llm/llm.types.js";

const baseContext: ExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  maxAgentSteps: 5,
  maxDatabaseQueries: 3,
  deadlineAt: 100_000,
};

function createDeps(overrides: {
  llmProvider?: LLMProvider;
  getDatabaseSchema?: ReturnType<typeof vi.fn>;
  executeReadonlyQuery?: ReturnType<typeof vi.fn>;
  executionContext?: ExecutionContext;
  now?: () => number;
}) {
  return {
    llmProvider: overrides.llmProvider ?? {
      providerName: "mock",
      generateDecision: vi.fn(),
    },
    tools: {
      getDatabaseSchema: {
        execute: overrides.getDatabaseSchema ?? vi.fn(),
      },
      executeReadonlyQuery: {
        execute: overrides.executeReadonlyQuery ?? vi.fn(),
      },
    },
    executionContext: overrides.executionContext ?? baseContext,
    now: overrides.now ?? (() => 1_000),
  };
}

describe("createAgentNodes", () => {
  it("decideNextAction updates decision and increments step", async () => {
    const generateDecision = vi.fn().mockResolvedValueOnce({
      decision: {
        action: "tool_call",
        toolCalls: [{ toolName: "get_database_schema", arguments: {} }],
      },
      model: "mock-model",
    });

    const nodes = createAgentNodes(
      createDeps({
        llmProvider: { providerName: "mock", generateDecision },
      })
    );

    const update = await nodes.decideNextAction(
      createInitialAgentState("What is net revenue?")
    );

    expect(update.currentStep).toBe(1);
    expect(update.status).toBe("running");
    expect(update.currentDecision).toEqual({
      action: "tool_call",
      toolCalls: [{ toolName: "get_database_schema", arguments: {} }],
    });
  });

  it("decideNextAction stops when step budget or deadline is exhausted", async () => {
    const generateDecision = vi.fn();
    const nodes = createAgentNodes(
      createDeps({
        llmProvider: { providerName: "mock", generateDecision },
        executionContext: { ...baseContext, maxAgentSteps: 2 },
      })
    );

    const stepStop = await nodes.decideNextAction({
      ...createInitialAgentState("Q"),
      currentStep: 2,
    });
    expect(stepStop).toMatchObject({
      status: "stopped",
      stopReason: "Maximum agent steps reached",
    });
    expect(generateDecision).not.toHaveBeenCalled();

    const deadlineNodes = createAgentNodes(
      createDeps({
        llmProvider: { providerName: "mock", generateDecision },
        executionContext: { ...baseContext, deadlineAt: 500 },
        now: () => 500,
      })
    );
    const timeStop = await deadlineNodes.decideNextAction(
      createInitialAgentState("Q")
    );
    expect(timeStop).toMatchObject({
      status: "stopped",
      stopReason: "Execution time budget exhausted",
    });
  });

  it("decideNextAction maps clarification, safe_stop, and provider errors", async () => {
    const clarifyNodes = createAgentNodes(
      createDeps({
        llmProvider: {
          providerName: "mock",
          generateDecision: vi.fn().mockResolvedValueOnce({
            decision: {
              action: "clarification",
              question: "Which year?",
              reason: "Ambiguous date range",
            },
            model: "mock",
          }),
        },
      })
    );
    const clarify = await clarifyNodes.decideNextAction(
      createInitialAgentState("Show revenue")
    );
    expect(clarify.status).toBe("needs_clarification");
    expect(clarify.clarificationRequest).toEqual({
      question: "Which year?",
      reason: "Ambiguous date range",
    });

    const failNodes = createAgentNodes(
      createDeps({
        llmProvider: {
          providerName: "mock",
          generateDecision: vi
            .fn()
            .mockRejectedValueOnce(LlmProviderError.timeout()),
        },
      })
    );
    const failed = await failNodes.decideNextAction(
      createInitialAgentState("Show revenue")
    );
    expect(failed.status).toBe("failed");
    expect(failed.stopReason).toBe("LLM provider request timed out");
  });

  it("validateToolCalls enforces query budget limits", async () => {
    const nodes = createAgentNodes(
      createDeps({
        executionContext: { ...baseContext, maxDatabaseQueries: 1 },
      })
    );

    const stopUpdate = await nodes.validateToolCalls({
      ...createInitialAgentState("Q"),
      queryCount: 1,
      currentDecision: {
        action: "tool_call",
        toolCalls: [
          { toolName: "execute_readonly_query", arguments: { sql: "SELECT 1" } },
        ],
      },
    });

    expect(stopUpdate).toMatchObject({
      status: "stopped",
      stopReason: "Maximum database queries reached",
      pendingToolCalls: [],
    });
  });

  it("executeTools runs tool calls sequentially and records query metadata", async () => {
    const order: string[] = [];
    const getDatabaseSchema = vi.fn().mockImplementation(async () => {
      order.push("schema");
      return {
        status: "success" as const,
        toolName: "get_database_schema" as const,
        data: { schema: "ecommerce", mode: "overview", tables: [] },
        durationMs: 5,
      };
    });
    const executeReadonlyQuery = vi.fn().mockImplementation(async () => {
      order.push("query");
      return {
        status: "success" as const,
        toolName: "execute_readonly_query" as const,
        data: {
          columns: ["count"],
          rows: [{ count: "10" }],
          rowCount: 1,
          truncated: false,
          referencedTables: ["ecommerce.orders"],
        },
        durationMs: 12,
      };
    });

    const nodes = createAgentNodes(
      createDeps({ getDatabaseSchema, executeReadonlyQuery })
    );

    const update = await nodes.executeTools({
      ...createInitialAgentState("Count orders"),
      pendingToolCalls: [
        { toolName: "get_database_schema", arguments: {} },
        {
          toolName: "execute_readonly_query",
          arguments: { sql: "SELECT COUNT(*) FROM ecommerce.orders" },
        },
      ],
    });

    expect(order).toEqual(["schema", "query"]);
    expect(update.queryCount).toBe(1);
    expect(update.pendingToolCalls).toEqual([]);
    expect(update.toolResults).toHaveLength(2);
    expect(update.executedQueries).toHaveLength(1);
  });

  it("observeResults records evidence and updates investigation summary", async () => {
    const nodes = createAgentNodes(createDeps({}));
    const update = await nodes.observeResults({
      ...createInitialAgentState("Count orders"),
      currentStep: 1,
      currentDecision: {
        action: "tool_call",
        toolCalls: [
          {
            toolName: "execute_readonly_query",
            arguments: { sql: "SELECT COUNT(*) FROM ecommerce.orders" },
          },
        ],
      },
      toolResults: [
        {
          toolName: "execute_readonly_query",
          arguments: { sql: "SELECT COUNT(*) FROM ecommerce.orders" },
          status: "success",
          data: {
            columns: ["count"],
            rows: [{ count: "10" }],
            rowCount: 1,
            truncated: false,
          },
          durationMs: 10,
        },
      ],
    });

    expect(update.evidence).toHaveLength(1);
    expect(update.investigationSummary).toContain("Step 1:");
    expect(update.investigationSummary).toContain("1 row(s)");
  });
});
