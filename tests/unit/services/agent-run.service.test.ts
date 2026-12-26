import { describe, expect, it, vi } from "vitest";
import { AgentRunService } from "../../../src/services/agent-run.service.js";

const now = new Date("2026-01-01T00:00:00.000Z");

describe("AgentRunService", () => {
  it("executes a multi-step run and persists decisions, tool executions, evidence, and final status", async () => {
    const agentRunRepository = {
      create: vi.fn().mockResolvedValueOnce({
        id: "run-1",
        conversationId: "conv-1",
        userMessageId: "msg-1",
        assistantMessageId: null,
        status: "running",
        analyticalGoal: null,
        investigationSummary: "",
        currentStep: 0,
        queryCount: 0,
        stopReason: null,
        startedAt: now,
        completedAt: null,
        createdAt: now,
      }),
      complete: vi.fn().mockImplementation(async (id: string, input: Record<string, unknown>) => ({
        id,
        conversationId: "conv-1",
        userMessageId: "msg-1",
        assistantMessageId: null,
        ...input,
        analyticalGoal: null,
        startedAt: now,
        completedAt: now,
        createdAt: now,
      })),
    };

    const agentDecisionRepository = {
      create: vi.fn().mockImplementation(async (input: { stepNumber: number; action: string }) => ({
        id: `dec-${input.stepNumber}`,
        agentRunId: "run-1",
        stepNumber: input.stepNumber,
        action: input.action,
        decisionData: {},
        createdAt: now,
      })),
    };

    const toolExecutionRepository = {
      create: vi.fn().mockResolvedValueOnce({
        id: "te-1",
        agentDecisionId: "dec-1",
        toolName: "execute_readonly_query",
        arguments: {},
        status: "success",
        result: {},
        errorCode: null,
        errorMessage: null,
        retryable: false,
        durationMs: 12,
        createdAt: now,
      }),
    };

    const recordEvidence = vi.fn().mockResolvedValueOnce({
      id: "ev-1",
      agentRunId: "run-1",
      toolExecutionId: "te-1",
      description: "Query returned 1 row(s).",
      data: { rowCount: 1 },
      createdAt: now,
    });

    const generateDecision = vi
      .fn()
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({
        decision: { action: "final_answer" },
        model: "mock",
      });

    const service = new AgentRunService({
      llmProvider: { providerName: "mock", generateDecision },
      tools: {
        getDatabaseSchema: { execute: vi.fn() },
        executeReadonlyQuery: {
          execute: vi.fn().mockResolvedValueOnce({
            status: "success",
            toolName: "execute_readonly_query",
            data: {
              columns: ["count"],
              rows: [{ count: "42" }],
              rowCount: 1,
              truncated: false,
              referencedTables: ["ecommerce.orders"],
            },
            durationMs: 12,
          }),
        },
      },
      contextLoader: {
        loadContext: vi.fn().mockResolvedValueOnce({
          conversationId: "conv-1",
          messages: [],
        }),
      },
      agentRunRepository,
      agentDecisionRepository,
      toolExecutionRepository,
      evidenceFindingService: { recordEvidence },
    });

    const result = await service.executeRun({
      auth: {
        userId: "11111111-1111-4111-8111-111111111111",
        tenantId: "22222222-2222-4222-8222-222222222222",
      },
      conversationId: "conv-1",
      userMessageId: "msg-1",
      userQuestion: "How many orders?",
      budget: { maxAgentSteps: 5, maxDatabaseQueries: 5, timeoutMs: 30_000 },
    });

    expect(agentRunRepository.create).toHaveBeenCalledTimes(1);
    expect(agentDecisionRepository.create).toHaveBeenCalledTimes(2);
    expect(toolExecutionRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        agentDecisionId: "dec-1",
        toolName: "execute_readonly_query",
        status: "success",
      })
    );
    expect(recordEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        agentRunId: "run-1",
        toolExecutionId: "te-1",
      })
    );
    expect(agentRunRepository.complete).toHaveBeenCalledWith(
      "run-1",
      expect.objectContaining({
        status: "completed",
        currentStep: 2,
        queryCount: 1,
      })
    );
    expect(result.persistedEvidence).toHaveLength(1);
  });
});
