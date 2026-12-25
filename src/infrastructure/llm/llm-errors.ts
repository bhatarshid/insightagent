import { AppError } from "../../common/errors/app-error.js";

export type LlmProviderErrorCode =
  | "LLM_AUTH_ERROR"
  | "LLM_RATE_LIMIT"
  | "LLM_TIMEOUT"
  | "LLM_TOKEN_LIMIT"
  | "LLM_CONNECTION_ERROR"
  | "LLM_INVALID_RESPONSE"
  | "LLM_PROVIDER_ERROR";

export class LlmProviderError extends AppError {
  public readonly retryable: boolean;

  constructor(
    message: string,
    code: LlmProviderErrorCode,
    statusCode: number,
    retryable: boolean
  ) {
    super(message, statusCode, code, true);
    this.retryable = retryable;
  }

  public static authFailed(): LlmProviderError {
    return new LlmProviderError(
      "LLM provider authentication failed",
      "LLM_AUTH_ERROR",
      502,
      false
    );
  }

  public static rateLimited(): LlmProviderError {
    return new LlmProviderError(
      "LLM provider rate limit exceeded",
      "LLM_RATE_LIMIT",
      503,
      true
    );
  }

  public static timeout(): LlmProviderError {
    return new LlmProviderError(
      "LLM provider request timed out",
      "LLM_TIMEOUT",
      504,
      true
    );
  }

  public static tokenLimitExceeded(): LlmProviderError {
    return new LlmProviderError(
      "LLM provider token limit exceeded",
      "LLM_TOKEN_LIMIT",
      502,
      false
    );
  }

  public static connectionFailed(): LlmProviderError {
    return new LlmProviderError(
      "Failed to connect to LLM provider",
      "LLM_CONNECTION_ERROR",
      503,
      true
    );
  }

  public static invalidResponse(
    message = "LLM provider returned an invalid response"
  ): LlmProviderError {
    return new LlmProviderError(message, "LLM_INVALID_RESPONSE", 502, true);
  }

  public static unexpected(): LlmProviderError {
    return new LlmProviderError(
      "LLM provider request failed",
      "LLM_PROVIDER_ERROR",
      502,
      false
    );
  }
}
