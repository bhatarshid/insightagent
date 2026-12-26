import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import type { JwtConfig } from "../../../src/common/auth/jwt.js";
import { createAuthMiddleware } from "../../../src/middleware/auth.middleware.js";
import { createAuthRouter } from "../../../src/routes/auth.routes.js";
import { createConversationRouter } from "../../../src/routes/conversation.routes.js";
import { ConversationService } from "../../../src/services/conversation.service.js";

const jwtConfig: JwtConfig = {
  secret: "a-very-strong-test-secret-that-is-over-32-chars",
  issuer: "insight-agent",
  audience: "insight-agent-api",
};

const tenantId = "22222222-2222-4222-8222-222222222222";
const userId = "11111111-1111-4111-8111-111111111111";
const now = new Date("2026-01-01T00:00:00.000Z");

function buildTestApp() {
  const tenants = new Map<string, { id: string; name: string; status: "active" | "inactive"; createdAt: Date; updatedAt: Date }>();
  const users = new Map<string, { id: string; tenantId: string; email: string; displayName: string; role: string; status: "active" | "inactive"; createdAt: Date; updatedAt: Date }>();

  const tenantRepository = {
    create: vi.fn().mockImplementation(async (input: { name: string }) => {
      const tenant = { id: tenantId, name: input.name, status: "active" as const, createdAt: now, updatedAt: now };
      tenants.set(tenant.id, tenant);
      return tenant;
    }),
    findById: vi.fn().mockImplementation(async (id: string) => tenants.get(id) ?? null),
  };

  const userRepository = {
    create: vi.fn().mockImplementation(async (input: { tenantId: string; email: string; displayName: string; role: string }) => {
      const user = { id: userId, ...input, status: "active" as const, createdAt: now, updatedAt: now };
      users.set(user.id, user);
      return user;
    }),
    findById: vi.fn().mockImplementation(async (id: string, tId: string) => {
      const user = users.get(id);
      return user && user.tenantId === tId ? user : null;
    }),
    findByTenantAndEmail: vi.fn().mockImplementation(async (tId: string, email: string) => {
      for (const user of users.values()) {
        if (user.tenantId === tId && user.email === email) return user;
      }
      return null;
    }),
  };

  const authRouter = createAuthRouter({
    jwtConfig,
    tenantRepository,
    userRepository,
  });

  const conversationRouter = createConversationRouter({
    authMiddleware: createAuthMiddleware({
      jwtConfig,
      tenantRepository,
      userRepository,
    }),
    conversationService: new ConversationService({
      conversationRepository: {
        create: vi.fn(),
        findByIdForUser: vi.fn(),
        listByUser: vi.fn().mockResolvedValue([]),
        archive: vi.fn(),
      },
      messageRepository: {
        create: vi.fn(),
        listByConversation: vi.fn().mockResolvedValue([]),
      },
    }),
  });

  const app = createApp({
    env: { NODE_ENV: "test", LOG_LEVEL: "silent" },
    authRouter,
    conversationRouter,
  });

  return { app };
}

describe("Auth bootstrap API (/api/v1/auth)", () => {
  it("creates a tenant, creates a user, issues a JWT, and accesses protected routes", async () => {
    const { app } = buildTestApp();

    const tenantRes = await request(app)
      .post("/api/v1/auth/tenants")
      .send({ name: "Demo Tenant" });
    expect(tenantRes.status).toBe(201);
    expect(tenantRes.body.data.id).toBe(tenantId);

    const userRes = await request(app)
      .post("/api/v1/auth/users")
      .send({
        tenantId,
        email: "Demo@Example.com",
        displayName: "Demo User",
        role: "analyst",
      });
    expect(userRes.status).toBe(201);
    expect(userRes.body.data.email).toBe("demo@example.com");

    const tokenRes = await request(app)
      .post("/api/v1/auth/token")
      .send({ tenantId, email: "demo@example.com" });
    expect(tokenRes.status).toBe(200);
    expect(typeof tokenRes.body.data.token).toBe("string");

    const convRes = await request(app)
      .get("/api/v1/conversations")
      .set("Authorization", `Bearer ${tokenRes.body.data.token}`);
    expect(convRes.status).toBe(200);
    expect(convRes.body.data).toEqual([]);
  });

  it("returns 404 when creating a user for a missing tenant", async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post("/api/v1/auth/users")
      .send({
        tenantId,
        email: "demo@example.com",
        displayName: "Demo User",
      });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("TENANT_NOT_FOUND");
  });

  it("returns 400 for invalid email or extra body fields", async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post("/api/v1/auth/token")
      .send({ tenantId, email: "not-an-email", extra: true });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
