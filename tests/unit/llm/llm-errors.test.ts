import { describe, expect, it } from "vitest";
import { LlmProviderError } from "../../../src/infrastructure/llm/llm-errors.js";

describe("LlmProviderError", () => {
  it("classifies retryable provider errors properly", () => {
    expect(LlmProviderError.rateLimited()).toMatchObject({
      code: "LLM_RATE_LIMIT",
      statusCode: 503,
      retryable: true,
    });
    expect(LlmProviderError.timeout()).toMatchObject({
      code: "LLM_TIMEOUT",
      statusCode: 504,
      retryable: true,
    });
    expect(LlmProviderError.connectionFailed()).toMatchObject({
      code: "LLM_CONNECTION_ERROR",
      statusCode: 503,
      retryable: true,
    });
    expect(LlmProviderError.invalidResponse()).toMatchObject({
      code: "LLM_INVALID_RESPONSE",
      statusCode: 502,
      retryable: true,
    });
  });

  it("classifies non-retryable provider errors properly", () => {
    expect(LlmProviderError.authFailed()).toMatchObject({
      code: "LLM_AUTH_ERROR",
      statusCode: 502,
      retryable: false,
    });
    expect(LlmProviderError.tokenLimitExceeded()).toMatchObject({
      code: "LLM_TOKEN_LIMIT",
      statusCode: 502,
      retryable: false,
    });
    expect(LlmProviderError.unexpected()).toMatchObject({
      code: "LLM_PROVIDER_ERROR",
      statusCode: 502,
      retryable: false,
    });
  });
});
