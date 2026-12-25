import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { BadRequestError } from "../../../src/common/errors/app-error.js";
import { createLogger } from "../../../src/infrastructure/logging/logger.js";
import { createErrorHandler } from "../../../src/middleware/error-handler.middleware.js";
import { requestContextMiddleware } from "../../../src/middleware/request-context.middleware.js";

const testEnv = {
  NODE_ENV: "test" as const,
  LOG_LEVEL: "silent" as const,
};

describe("Express app foundation", () => {
  it("returns ok status from GET /health without exposing sensitive configuration", async () => {
    const app = createApp({ env: testEnv });

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(typeof response.body.timestamp).toBe("string");
    expect(typeof response.body.uptimeSeconds).toBe("number");
    expect(response.headers["x-request-id"]).toBeTruthy();
    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.body).not.toHaveProperty("APP_DATABASE_URL");
    expect(response.body).not.toHaveProperty("LLM_API_KEY");
  });

  it("echoes a valid client-provided x-request-id header", async () => {
    const app = createApp({ env: testEnv });

    const response = await request(app)
      .get("/health")
      .set("x-request-id", "req-test-123");

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toBe("req-test-123");
  });

  it("returns a consistent 404 error response for unknown routes", async () => {
    const app = createApp({ env: testEnv });

    const response = await request(app).get("/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: {
        code: "NOT_FOUND",
        message: "Route GET /does-not-exist not found",
      },
    });
    expect(typeof response.body.error.requestId).toBe("string");
  });

  it("returns a 400 error response for malformed JSON payloads", async () => {
    const app = createApp({ env: testEnv });

    const response = await request(app)
      .post("/health")
      .set("Content-Type", "application/json")
      .send("{ invalid json");

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON",
      },
    });
    expect(typeof response.body.error.requestId).toBe("string");
  });

  it("handles AppError and hides internals for unexpected errors", async () => {
    const logger = createLogger(testEnv);
    const app = express();
    app.use(requestContextMiddleware);

    app.get("/app-error", (_req, _res, next) => {
      next(new BadRequestError("Invalid parameter", "INVALID_PARAM"));
    });

    app.get("/unexpected-error", () => {
      throw new Error("Sensitive database stack detail");
    });

    app.use(createErrorHandler(logger));

    const appErrorResponse = await request(app).get("/app-error");
    expect(appErrorResponse.status).toBe(400);
    expect(appErrorResponse.body).toMatchObject({
      error: {
        code: "INVALID_PARAM",
        message: "Invalid parameter",
      },
    });

    const unexpectedResponse = await request(app).get("/unexpected-error");
    expect(unexpectedResponse.status).toBe(500);
    expect(unexpectedResponse.body).toMatchObject({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
      },
    });
    expect(JSON.stringify(unexpectedResponse.body)).not.toContain(
      "Sensitive database stack detail"
    );
  });
});
