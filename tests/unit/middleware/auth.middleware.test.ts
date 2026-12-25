import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { signAuthToken, type JwtConfig } from "../../../src/common/auth/jwt.js";
import {
  ForbiddenError,
  UnauthorizedError,
} from "../../../src/common/errors/app-error.js";
import { createExecutionContext } from "../../../src/common/types/execution-context.js";
import { createAuthMiddleware } from "../../../src/middleware/auth.middleware.js";

const jwtConfig: JwtConfig = {
  secret: "a-very-strong-test-secret-that-is-over-32-chars",
  issuer: "insight-agent",
  audience: "insight-agent-api",
};

const userId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-01-01T00:00:00.000Z");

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
  email: "analyst@acme.com",
  displayName: "Analyst",
  role: "analyst",
  status: "active" as const,
  createdAt: now,
  updatedAt: now,
};

function createReq(authorization?: string): Request {
  return {
    headers: authorization ? { authorization } : {},
  } as unknown as Request;
}

describe("createExecutionContext", () => {
  it("builds a trusted execution context with computed deadline", () => {
    const context = createExecutionContext(
      { userId, tenantId },
      { maxAgentSteps: 8, maxDatabaseQueries: 5, timeoutMs: 30_000 },
      1_000
    );

    expect(context).toEqual({
      userId,
      tenantId,
      maxAgentSteps: 8,
      maxDatabaseQueries: 5,
      deadlineAt: 31_000,
    });
  });
});

describe("createAuthMiddleware", () => {
  it("authenticates a valid Bearer token for an active user and tenant", async () => {
    const token = signAuthToken({ userId, tenantId }, jwtConfig);
    const tenantRepository = { findById: vi.fn().mockResolvedValue(activeTenant) };
    const userRepository = { findById: vi.fn().mockResolvedValue(activeUser) };
    const middleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository,
      userRepository,
    });

    const req = createReq(`Bearer ${token}`);
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, {} as Response, next);

    expect(tenantRepository.findById).toHaveBeenCalledWith(tenantId);
    expect(userRepository.findById).toHaveBeenCalledWith(userId, tenantId);
    expect(req.auth).toEqual({ userId, tenantId, role: "analyst" });
    expect(next).toHaveBeenCalledWith();
  });

  it("rejects missing or non-Bearer Authorization headers", async () => {
    const middleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository: { findById: vi.fn() },
      userRepository: { findById: vi.fn() },
    });

    const nextMissing = vi.fn() as unknown as NextFunction;
    await middleware(createReq(), {} as Response, nextMissing);
    expect(vi.mocked(nextMissing).mock.calls[0]?.[0]).toBeInstanceOf(
      UnauthorizedError
    );

    const nextBasic = vi.fn() as unknown as NextFunction;
    await middleware(createReq("Basic abc123"), {} as Response, nextBasic);
    expect(vi.mocked(nextBasic).mock.calls[0]?.[0]).toBeInstanceOf(
      UnauthorizedError
    );
  });

  it("rejects inactive tenants with ForbiddenError", async () => {
    const token = signAuthToken({ userId, tenantId }, jwtConfig);
    const middleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository: {
        findById: vi.fn().mockResolvedValue({ ...activeTenant, status: "inactive" }),
      },
      userRepository: { findById: vi.fn() },
    });

    const next = vi.fn() as unknown as NextFunction;
    await middleware(createReq(`Bearer ${token}`), {} as Response, next);

    const error: unknown = vi.mocked(next).mock.calls[0]?.[0];
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as ForbiddenError).code).toBe("TENANT_INACTIVE");
  });

  it("rejects missing users (or tenant mismatches) with UnauthorizedError", async () => {
    const token = signAuthToken({ userId, tenantId }, jwtConfig);
    const middleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository: { findById: vi.fn().mockResolvedValue(activeTenant) },
      userRepository: { findById: vi.fn().mockResolvedValue(null) },
    });

    const next = vi.fn() as unknown as NextFunction;
    await middleware(createReq(`Bearer ${token}`), {} as Response, next);

    expect(vi.mocked(next).mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);
  });

  it("rejects inactive users with ForbiddenError", async () => {
    const token = signAuthToken({ userId, tenantId }, jwtConfig);
    const middleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository: { findById: vi.fn().mockResolvedValue(activeTenant) },
      userRepository: {
        findById: vi.fn().mockResolvedValue({ ...activeUser, status: "inactive" }),
      },
    });

    const next = vi.fn() as unknown as NextFunction;
    await middleware(createReq(`Bearer ${token}`), {} as Response, next);

    const error: unknown = vi.mocked(next).mock.calls[0]?.[0];
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as ForbiddenError).code).toBe("USER_INACTIVE");
  });
});
