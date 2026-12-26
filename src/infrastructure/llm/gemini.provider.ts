import { GoogleGenAI } from "@google/genai";
import { parseAndValidateDecision } from "../../agent/decisions/decision-validator.js";
import { LlmProviderError } from "./llm-errors.js";
import type {
  GenerateDecisionRequest,
  GenerateDecisionResponse,
  GenerateTextRequest,
  GenerateTextResponse,
  LLMProvider,
  TokenUsage,
} from "./llm.types.js";

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

export interface GeminiGenerateContentResponse {
  text?: string;
  usageMetadata?: GeminiUsageMetadata;
}

export interface GeminiModelsClient {
  generateContent(params: {
    model: string;
    contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>;
    config: {
      systemInstruction: string;
      responseMimeType: string;
      temperature?: number;
      maxOutputTokens?: number;
    };
  }): Promise<GeminiGenerateContentResponse>;
}

export interface GeminiProviderConfig {
  apiKey: string;
  model: string;
  defaultTimeoutMs: number;
}

function mapTokenUsage(
  metadata: GeminiUsageMetadata | undefined
): TokenUsage | undefined {
  if (!metadata) {
    return undefined;
  }

  return {
    ...(metadata.promptTokenCount !== undefined
      ? { inputTokens: metadata.promptTokenCount }
      : {}),
    ...(metadata.candidatesTokenCount !== undefined
      ? { outputTokens: metadata.candidatesTokenCount }
      : {}),
    ...(metadata.totalTokenCount !== undefined
      ? { totalTokens: metadata.totalTokenCount }
      : {}),
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(LlmProviderError.timeout());
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export function mapGeminiError(error: unknown): LlmProviderError {
  if (error instanceof LlmProviderError) {
    return error;
  }

  const record =
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)
      : {};

  const status = typeof record.status === "number" ? record.status : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const normalized = rawMessage.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    normalized.includes("api key") ||
    normalized.includes("api_key") ||
    normalized.includes("permission_denied") ||
    normalized.includes("unauthorized")
  ) {
    return LlmProviderError.authFailed();
  }

  if (
    status === 429 ||
    normalized.includes("resource_exhausted") ||
    normalized.includes("rate limit") ||
    normalized.includes("quota")
  ) {
    return LlmProviderError.rateLimited();
  }

  if (
    status === 408 ||
    status === 504 ||
    normalized.includes("timeout") ||
    normalized.includes("timed out") ||
    normalized.includes("deadline_exceeded") ||
    normalized.includes("etimedout")
  ) {
    return LlmProviderError.timeout();
  }

  if (
    normalized.includes("token limit") ||
    normalized.includes("context length") ||
    normalized.includes("max_tokens")
  ) {
    return LlmProviderError.tokenLimitExceeded();
  }

  if (
    normalized.includes("econnrefused") ||
    normalized.includes("enotfound") ||
    normalized.includes("fetch failed") ||
    normalized.includes("network")
  ) {
    return LlmProviderError.connectionFailed();
  }

  return LlmProviderError.unexpected();
}

export class GeminiProvider implements LLMProvider {
  public readonly providerName = "gemini";
  private readonly model: string;
  private readonly defaultTimeoutMs: number;
  private readonly modelsClient: GeminiModelsClient;

  constructor(
    config: GeminiProviderConfig,
    modelsClient?: GeminiModelsClient
  ) {
    this.model = config.model;
    this.defaultTimeoutMs = config.defaultTimeoutMs;
    this.modelsClient =
      modelsClient ?? new GoogleGenAI({ apiKey: config.apiKey }).models;
  }

  public async generateDecision(
    request: GenerateDecisionRequest
  ): Promise<GenerateDecisionResponse> {
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const contents = request.messages.map((message) => ({
      role: message.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: message.content }],
    }));

    let response: GeminiGenerateContentResponse;

    try {
      response = await withTimeout(
        this.modelsClient.generateContent({
          model: this.model,
          contents,
          config: {
            systemInstruction: request.systemInstruction,
            responseMimeType: "application/json",
            ...(request.temperature !== undefined
              ? { temperature: request.temperature }
              : {}),
            ...(request.maxOutputTokens !== undefined
              ? { maxOutputTokens: request.maxOutputTokens }
              : {}),
          },
        }),
        timeoutMs
      );
    } catch (error) {
      throw mapGeminiError(error);
    }

    const validation = parseAndValidateDecision(response.text);
    if (!validation.success) {
      throw LlmProviderError.invalidResponse(
        `LLM provider returned an invalid decision (${validation.code})`
      );
    }

    const usage = mapTokenUsage(response.usageMetadata);

    return {
      decision: validation.decision,
      model: this.model,
      ...(usage ? { usage } : {}),
    };
  }

  public async generateText(
    request: GenerateTextRequest
  ): Promise<GenerateTextResponse> {
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const contents = request.messages.map((message) => ({
      role: message.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: message.content }],
    }));

    let response: GeminiGenerateContentResponse;

    try {
      response = await withTimeout(
        this.modelsClient.generateContent({
          model: this.model,
          contents,
          config: {
            systemInstruction: request.systemInstruction,
            responseMimeType: "text/plain",
            ...(request.temperature !== undefined
              ? { temperature: request.temperature }
              : {}),
            ...(request.maxOutputTokens !== undefined
              ? { maxOutputTokens: request.maxOutputTokens }
              : {}),
          },
        }),
        timeoutMs
      );
    } catch (error) {
      throw mapGeminiError(error);
    }

    const text = response.text?.trim() ?? "";
    if (!text) {
      throw LlmProviderError.invalidResponse(
        "LLM provider returned an empty text response"
      );
    }

    const usage = mapTokenUsage(response.usageMetadata);

    return {
      text,
      model: this.model,
      ...(usage ? { usage } : {}),
    };
  }
}
