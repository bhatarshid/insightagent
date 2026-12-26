import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import { signAuthToken, type JwtConfig } from "../../../src/common/auth/jwt.js";
import { createAuthMiddleware } from "../../../src/middleware/auth.middleware.js";
import { createConversationRouter } from "../../../src/routes/conversation.routes.js";
import { AgentMessageService } from "../../../src/services/agent-message.service.js";
import { AgentRunService } from "../../../src/services/agent-run.service.js";
import { ConversationContextLoader } from "../../../src/services/conversation-context.loader.js";
import { ConversationService } from "../../../src/services/conversation.service.js";
import { FinalizerService } from "../../../src/services/finalizer.service.js";

const jwtConfig: JwtConfig = {
  secret: "a-very-strong-test-secret-that-is-over-32-chars",
  issuer: "insight-agent",
  audience: "insight-agent-api",
};

const userId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-01-01T00:00:00.000Z");

function buildApp(generateDecision: ReturnType<typeof vi.fn>, generateText: ReturnType<typeof vi.fn>) {
  const activeTenant = {
    id: tenantId,
    name: "Acme",
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
  };
  const activeUser = {
    id: userId,
    tenantId,
    email: "alice@acme.com",
    displayName: "Alice",
    role: "analyst",
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
  };
  const activeConversation = {
    id: conversationId,
    tenantId,
    userId,
    title: "Revenue Q1",
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
  };

  let msgCounter = 0;
  const messageRepository = {
    create: vi.fn().mockImplementation(async (input: { role: "user" | "assistant"; content: string; metadata?: Record<string, unknown> }) => {
      msgCounter += 1;
      return {
        id: `msg-${msgCounter}`,
        conversationId,
        role: input.role,
        content: input.content,
        metadata: input.metadata ?? {},
        createdAt: now,
      };
    }),
    listByConversation: vi.fn().mockResolvedValue([]),
  };

  const conversationRepository = {
    create: vi.fn(),
    findByIdForUser: vi.fn().mockResolvedValue(activeConversation),
    listByUser: vi.fn().mockResolvedValue([]),
    archive: vi.fn(),
  };

  const agentRunRepository = {
    create: vi.fn().mockResolvedValue({
      id: "run-1",
      conversationId,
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
      conversationId,
      userMessageId: "msg-1",
      ...input,
      analyticalGoal: null,
      startedAt: now,
      completedAt: now,
      createdAt: now,
    })),
  };

  const llmProvider = {
    providerName: "mock",
    generateDecision,
    generateText,
  };

  const conversationService = new ConversationService({
    conversationRepository,
    messageRepository,
  });

  const agentRunService = new AgentRunService({
    llmProvider,
    tools: {
      getDatabaseSchema: { execute: vi.fn() },
      executeReadonlyQuery: {
        execute: vi.fn().mockResolvedValue({
          status: "success",
          toolName: "execute_readonly_query",
          data: {
            columns: ["net_revenue"],
            rows: [{ net_revenue: "58420.75" }],
            rowCount: 1,
            truncated: false,
            referencedTables: ["ecommerce.orders", "ecommerce.payments"],
          },
          durationMs: 12,
        }),
      },
    },
    contextLoader: new ConversationContextLoader({
      conversationRepository,
      messageRepository,
    }),
    agentRunRepository,
    agentDecisionRepository: {
      create: vi.fn().mockImplementation(async (input: { stepNumber: number; action: string }) => ({
        id: `dec-${input.stepNumber}`,
        agentRunId: "run-1",
        stepNumber: input.stepNumber,
        action: input.action,
        decisionData: {},
        createdAt: now,
      })),
    },
    toolExecutionRepository: {
      create: vi.fn().mockResolvedValue({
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
    },
    evidenceFindingService: {
      recordEvidence: vi.fn().mockResolvedValue({
        id: "ev-1",
        agentRunId: "run-1",
        toolExecutionId: "te-1",
        description: "Query returned 1 row(s).",
        data: { rows: [{ net_revenue: "58420.75" }], rowCount: 1 },
        createdAt: now,
      }),
    },
  });

  const agentMessageService = new AgentMessageService({
    conversationService,
    messageRepository,
    agentRunRepository,
    agentRunService,
    finalizerService: new FinalizerService({ llmProvider }),
    budget: { maxAgentSteps: 5, maxDatabaseQueries: 5, timeoutMs: 30_000 },
  });

  const authMiddleware = createAuthMiddleware({
    jwtConfig,
    tenantRepository: { findById: vi.fn().mockResolvedValue(activeTenant) },
    userRepository: { findById: vi.fn().mockResolvedValue(activeUser) },
  });

  const app = createApp({
    env: { NODE_ENV: "test", LOG_LEVEL: "silent" },
    conversationRouter: createConversationRouter({
      authMiddleware,
      conversationService,
      agentMessageService,
    }),
  });

  return { app, agentRunRepository, messageRepository };
}

describe("POST /api/v1/conversations/:conversationId/messages", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const { app } = buildApp(vi.fn(), vi.fn());

    const response = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .send({ content: "What is net revenue?" });

    expect(response.status).toBe(401);
  });

  it("rejects empty messages and unexpected body fields with 400", async () => {
    const { app } = buildApp(vi.fn(), vi.fn());
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    const response = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "Hello", tenantId });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("runs the agent loop, finalizes the answer, and links assistant message to the run", async () => {
    const generateDecision = vi
      .fn()
      .mockResolvedValueOnce({
        decision: {
          action: "tool_call",
          toolCalls: [
            {
              toolName: "execute_readonly_query",
              arguments: { sql: "SELECT 58420.75 AS net_revenue" },
            },
          ],
        },
        model: "mock",
      })
      .mockResolvedValueOnce({
        decision: { action: "final_answer" },
        model: "mock",
      });
    const generateText = vi.fn().mockResolvedValueOnce({
      text: "Net revenue is 58,420.75.",
      model: "mock",
    });

    const { app, agentRunRepository, messageRepository } = buildApp(
      generateDecision,
      generateText
    );
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    const response = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "What is net revenue?" });

    expect(response.status).toBe(201);
    expect(response.body.data.assistantMessage.content).toBe(
      "Net revenue is 58,420.75."
    );
    expect(response.body.data.run).toMatchObject({
      id: "run-1",
      status: "completed",
      stepCount: 2,
      queryCount: 1,
      evidenceCount: 1,
      responseType: "answer",
    });
    expect(messageRepository.create).toHaveBeenCalledTimes(2);
    expect(agentRunRepository.complete).toHaveBeenLastCalledWith(
      "run-1",
      expect.objectContaining({ assistantMessageId: "msg-2" })
    );
  });

  it("returns clarification without invoking the finalizer LLM", async () => {
    const generateDecision = vi.fn().mockResolvedValueOnce({
      decision: {
        action: "clarification",
        question: "Which date range do you mean?",
        reason: "Ambiguous time range",
      },
      model: "mock",
    });
    const generateText = vi.fn();

    const { app } = buildApp(generateDecision, generateText);
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    const response = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "Show revenue" });

    expect(response.status).toBe(201);
    expect(response.body.data.assistantMessage.content).toBe(
      "Which date range do you mean?"
    );
    expect(response.body.data.run.status).toBe("needs_clarification");
    expect(response.body.data.run.responseType).toBe("clarification");
    expect(generateText).not.toHaveBeenCalled();
  });
});
