import { describe, expect, it } from "vitest";
import { loadEnv } from "../../../src/config/env.js";

describe("loadEnv", () => {
  it("applies defaults when optional and defaulted values are omitted", () => {
    const env = loadEnv({});

    expect(env).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      LOG_LEVEL: "info",
      APP_DATABASE_URL: undefined,
      ECOMMERCE_DATABASE_URL: undefined,
      LLM_PROVIDER: undefined,
      LLM_API_KEY: undefined,
      GEMINI_MODEL: "gemini-2.5-flash",
      LLM_TIMEOUT_MS: 30000,
      JWT_SECRET: undefined,
      JWT_ISSUER: "insight-agent",
      JWT_AUDIENCE: "insight-agent-api",
      MAX_AGENT_STEPS: 10,
      MAX_DATABASE_QUERIES: 10,
      AGENT_RUN_TIMEOUT_MS: 60000,
    });
  });

  it("parses valid environment variables", () => {
    const env = loadEnv({
      NODE_ENV: "production",
      PORT: "8080",
      LOG_LEVEL: "warn",
      APP_DATABASE_URL: "postgresql://app_user:secret@localhost:5432/insightagent",
      ECOMMERCE_DATABASE_URL:
        "postgres://agent_reader:secret@localhost:5432/insightagent",
      LLM_PROVIDER: "gemini",
      LLM_API_KEY: "test-api-key",
    });

    expect(env.NODE_ENV).toBe("production");
    expect(env.PORT).toBe(8080);
    expect(env.LOG_LEVEL).toBe("warn");
    expect(env.APP_DATABASE_URL).toBe(
      "postgresql://app_user:secret@localhost:5432/insightagent"
    );
    expect(env.ECOMMERCE_DATABASE_URL).toBe(
      "postgres://agent_reader:secret@localhost:5432/insightagent"
    );
    expect(env.LLM_PROVIDER).toBe("gemini");
    expect(env.LLM_API_KEY).toBe("test-api-key");
  });

  it("treats empty string values as unset", () => {
    const env = loadEnv({
      PORT: "",
      APP_DATABASE_URL: "   ",
      LLM_PROVIDER: "",
      LLM_API_KEY: "",
    });

    expect(env.PORT).toBe(3000);
    expect(env.APP_DATABASE_URL).toBeUndefined();
    expect(env.LLM_PROVIDER).toBeUndefined();
    expect(env.LLM_API_KEY).toBeUndefined();
  });

  it("rejects an invalid NODE_ENV", () => {
    expect(() => loadEnv({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });

  it("rejects a non-numeric or out-of-range PORT", () => {
    expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(/PORT/);
    expect(() => loadEnv({ PORT: "0" })).toThrow(/PORT/);
    expect(() => loadEnv({ PORT: "70000" })).toThrow(/PORT/);
  });

  it("rejects an invalid LOG_LEVEL", () => {
    expect(() => loadEnv({ LOG_LEVEL: "verbose" })).toThrow(/LOG_LEVEL/);
  });

  it("rejects database URLs with non-postgres schemes", () => {
    expect(() =>
      loadEnv({ APP_DATABASE_URL: "mysql://localhost:3306/db" })
    ).toThrow(/APP_DATABASE_URL/);
    expect(() =>
      loadEnv({ ECOMMERCE_DATABASE_URL: "http://example.com" })
    ).toThrow(/ECOMMERCE_DATABASE_URL/);
  });

  it("rejects an unsupported LLM_PROVIDER", () => {
    expect(() => loadEnv({ LLM_PROVIDER: "unknown-provider" })).toThrow(
      /LLM_PROVIDER/
    );
  });

  it("rejects a weak JWT_SECRET", () => {
    expect(() => loadEnv({ JWT_SECRET: "too-short" })).toThrow(/JWT_SECRET/);
  });

  it("does not leak secret values in validation error messages", () => {
    const fakeSecret = "super-secret-password-value";
    try {
      loadEnv({ APP_DATABASE_URL: `mysql://user:${fakeSecret}@localhost/db` });
      expect.unreachable("Expected loadEnv to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain(fakeSecret);
    }
  });
});
