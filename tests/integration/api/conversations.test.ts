import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import { signAuthToken, type JwtConfig } from "../../../src/common/auth/jwt.js";
import { createAuthMiddleware } from "../../../src/middleware/auth.middleware.js";
import { createConversationRouter } from "../../../src/routes/conversation.routes.js";
import { ConversationService } from "../../../src/services/conversation.service.js";

const jwtConfig: JwtConfig = {
  secret: "a-very-strong-test-secret-that-is-over-32-chars",
  issuer: "insight-agent",
  audience: "insight-agent-api",
};

const userId = "11111111-1111-4111-8111-111111111111";
const otherUserId = "44444444-4444-4444-8444-444444444444";
const tenantId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-01-01T00:00:00.000Z");

function buildTestApp() {
  const activeTenant = {
    id: tenantId,
    name: "Acme",
    status: "active" as const,
    createdAt: now,
    updatedAt: now,
  };

  const users = new Map([
    [
      userId,
      {
        id: userId,
        tenantId,
        email: "alice@acme.com",
        displayName: "Alice",
        role: "analyst",
        status: "active" as const,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      otherUserId,
      {
        id: otherUserId,
        tenantId,
        email: "bob@acme.com",
        displayName: "Bob",
        role: "analyst",
        status: "active" as const,
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  const conversationRepository = {
    create: vi.fn(),
    findByIdForUser: vi.fn(),
    listByUser: vi.fn(),
    archive: vi.fn(),
  };

  const messageRepository = {
    create: vi.fn(),
    listByConversation: vi.fn(),
  };

  const authMiddleware = createAuthMiddleware({
    jwtConfig,
    tenantRepository: {
      findById: vi.fn().mockImplementation(async (id: string) =>
        id === tenantId ? activeTenant : null
      ),
    },
    userRepository: {
      findById: vi.fn().mockImplementation(async (id: string, tId: string) => {
        const user = users.get(id);
        return user && user.tenantId === tId ? user : null;
      }),
    },
  });

  const conversationService = new ConversationService({
    conversationRepository,
    messageRepository,
  });

  const conversationRouter = createConversationRouter({
    authMiddleware,
    conversationService,
  });

  const app = createApp({
    env: { NODE_ENV: "test", LOG_LEVEL: "silent" },
    conversationRouter,
  });

  return { app, conversationRepository, messageRepository };
}

describe("Conversation API integration", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const { app } = buildTestApp();

    const response = await request(app).get("/api/v1/conversations");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("creates a conversation using trusted JWT identity", async () => {
    const { app, conversationRepository } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    conversationRepository.create.mockResolvedValueOnce({
      id: conversationId,
      tenantId,
      userId,
      title: "Monthly Revenue",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const response = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Monthly Revenue" });

    expect(response.status).toBe(201);
    expect(response.body.data.title).toBe("Monthly Revenue");
    expect(conversationRepository.create).toHaveBeenCalledWith({
      tenantId,
      userId,
      title: "Monthly Revenue",
    });
  });

  it("rejects attempts to override tenantId in request body", async () => {
    const { app, conversationRepository } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    const response = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Spoofed Tenant",
        tenantId: "99999999-9999-4999-8999-999999999999",
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(conversationRepository.create).not.toHaveBeenCalled();
  });

  it("lists conversations with pagination metadata", async () => {
    const { app, conversationRepository } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    conversationRepository.listByUser.mockResolvedValueOnce([
      {
        id: conversationId,
        tenantId,
        userId,
        title: "Monthly Revenue",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const response = await request(app)
      .get("/api/v1/conversations?limit=10&offset=0")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination).toEqual({
      limit: 10,
      offset: 0,
      count: 1,
    });
  });

  it("returns 404 when a user tries to access another user's conversation", async () => {
    const { app, conversationRepository } = buildTestApp();
    const otherToken = signAuthToken({ userId: otherUserId, tenantId }, jwtConfig);

    conversationRepository.findByIdForUser.mockResolvedValueOnce(null);

    const response = await request(app)
      .get(`/api/v1/conversations/${conversationId}`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("CONVERSATION_NOT_FOUND");
  });

  it("returns 400 for an invalid conversation UUID param", async () => {
    const { app } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    const response = await request(app)
      .get("/api/v1/conversations/not-a-uuid")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("archives a conversation via DELETE without hard-deleting", async () => {
    const { app, conversationRepository } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    conversationRepository.archive.mockResolvedValueOnce({
      id: conversationId,
      tenantId,
      userId,
      title: "Monthly Revenue",
      status: "archived",
      createdAt: now,
      updatedAt: now,
    });

    const response = await request(app)
      .delete(`/api/v1/conversations/${conversationId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("archived");
  });

  it("lists messages for an owned conversation", async () => {
    const { app, conversationRepository, messageRepository } = buildTestApp();
    const token = signAuthToken({ userId, tenantId }, jwtConfig);

    conversationRepository.findByIdForUser.mockResolvedValueOnce({
      id: conversationId,
      tenantId,
      userId,
      title: "Monthly Revenue",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    messageRepository.listByConversation.mockResolvedValueOnce([
      {
        id: "55555555-5555-4555-8555-555555555555",
        conversationId,
        role: "user",
        content: "What was Q1 revenue?",
        metadata: {},
        createdAt: now,
      },
    ]);

    const response = await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination).toEqual({
      limit: 50,
      offset: 0,
      count: 1,
    });
  });
});
