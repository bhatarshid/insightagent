import { describe, expect, it, vi } from "vitest";
import {
  GeminiProvider,
  type GeminiModelsClient,
} from "../../../src/infrastructure/llm/gemini.provider.js";
import { LlmProviderError } from "../../../src/infrastructure/llm/llm-errors.js";

const baseConfig = {
  apiKey: "test-gemini-key",
  model: "gemini-2.5-flash",
  defaultTimeoutMs: 5000,
};

const baseRequest = {
  systemInstruction: "Return a valid JSON decision.",
  messages: [{ role: "user" as const, content: "What was revenue last month?" }],
};

function createMockClient(
  impl: GeminiModelsClient["generateContent"]
): GeminiModelsClient {
  return {
    generateContent: vi.fn(impl),
  };
}

describe("GeminiProvider", () => {
  it("returns a validated decision and captures token usage", async () => {
    const mockClient = createMockClient(async () => ({
      text: JSON.stringify({
        action: "tool_call",
        toolCalls: [
          {
            toolName: "get_database_schema",
            arguments: { tables: ["orders"] },
          },
        ],
      }),
      usageMetadata: {
        promptTokenCount: 120,
        candidatesTokenCount: 35,
        totalTokenCount: 155,
      },
    }));

    const provider = new GeminiProvider(baseConfig, mockClient);
    const result = await provider.generateDecision(baseRequest);

    expect(result).toEqual({
      decision: {
        action: "tool_call",
        toolCalls: [
          {
            toolName: "get_database_schema",
            arguments: { tables: ["orders"] },
          },
        ],
      },
      model: "gemini-2.5-flash",
      usage: {
        inputTokens: 120,
        outputTokens: 35,
        totalTokens: 155,
      },
    });
  });

  it("maps assistant role to model and passes JSON responseMimeType", async () => {
    const mockClient = createMockClient(async () => ({
      text: JSON.stringify({ action: "final_answer" }),
    }));

    const provider = new GeminiProvider(baseConfig, mockClient);
    await provider.generateDecision({
      systemInstruction: "System",
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
      ],
      temperature: 0,
      maxOutputTokens: 512,
    });

    expect(mockClient.generateContent).toHaveBeenCalledWith({
      model: "gemini-2.5-flash",
      contents: [
        { role: "user", parts: [{ text: "Hi" }] },
        { role: "model", parts: [{ text: "Hello" }] },
      ],
      config: {
        systemInstruction: "System",
        responseMimeType: "application/json",
        temperature: 0,
        maxOutputTokens: 512,
      },
    });
  });

  it("throws LLM_INVALID_RESPONSE when the model returns malformed JSON or invalid decision", async () => {
    const badJsonClient = createMockClient(async () => ({
      text: "not valid json",
    }));
    const badJsonProvider = new GeminiProvider(baseConfig, badJsonClient);

    await expect(
      badJsonProvider.generateDecision(baseRequest)
    ).rejects.toMatchObject({
      code: "LLM_INVALID_RESPONSE",
      retryable: true,
    });

    const badToolClient = createMockClient(async () => ({
      text: JSON.stringify({
        action: "tool_call",
        toolCalls: [{ toolName: "drop_database", arguments: {} }],
      }),
    }));
    const badToolProvider = new GeminiProvider(baseConfig, badToolClient);

    await expect(
      badToolProvider.generateDecision(baseRequest)
    ).rejects.toMatchObject({
      code: "LLM_INVALID_RESPONSE",
      retryable: true,
    });
  });

  it("normalizes provider errors without exposing raw messages", async () => {
    const authClient = createMockClient(async () => {
      throw Object.assign(new Error("API_KEY invalid: secret-123"), {
        status: 401,
      });
    });

    try {
      await new GeminiProvider(baseConfig, authClient).generateDecision(
        baseRequest
      );
      expect.unreachable("Expected LlmProviderError");
    } catch (error) {
      expect(error).toBeInstanceOf(LlmProviderError);
      expect((error as LlmProviderError).code).toBe("LLM_AUTH_ERROR");
      expect((error as LlmProviderError).retryable).toBe(false);
      expect((error as LlmProviderError).message).not.toContain("secret-123");
    }

    const rateLimitClient = createMockClient(async () => {
      throw Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 });
    });
    await expect(
      new GeminiProvider(baseConfig, rateLimitClient).generateDecision(
        baseRequest
      )
    ).rejects.toMatchObject({
      code: "LLM_RATE_LIMIT",
      retryable: true,
    });

    const networkClient = createMockClient(async () => {
      throw new Error("fetch failed: ECONNREFUSED");
    });
    await expect(
      new GeminiProvider(baseConfig, networkClient).generateDecision(
        baseRequest
      )
    ).rejects.toMatchObject({
      code: "LLM_CONNECTION_ERROR",
      retryable: true,
    });
  });

  it("times out requests that exceed timeoutMs", async () => {
    const slowClient = createMockClient(
      () => new Promise(() => {})
    );

    const provider = new GeminiProvider(
      { ...baseConfig, defaultTimeoutMs: 25 },
      slowClient
    );

    await expect(provider.generateDecision(baseRequest)).rejects.toMatchObject({
      code: "LLM_TIMEOUT",
      statusCode: 504,
      retryable: true,
    });
  });
});
