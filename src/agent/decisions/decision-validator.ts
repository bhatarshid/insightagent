import { AppError } from "../../common/errors/app-error.js";
import {
  agentDecisionSchema,
  type AgentDecision,
} from "./agent-decision.schema.js";

export type DecisionValidationErrorCode =
  | "MALFORMED_JSON"
  | "INVALID_DECISION";

export type DecisionValidationResult =
  | {
      success: true;
      decision: AgentDecision;
    }
  | {
      success: false;
      code: DecisionValidationErrorCode;
      message: string;
      issues: string[];
    };

export class DecisionValidationError extends AppError {
  public readonly issues: string[];

  constructor(
    message: string,
    code: DecisionValidationErrorCode = "INVALID_DECISION",
    issues: string[] = []
  ) {
    super(message, 502, code, true);
    this.issues = issues;
  }
}

export function parseAndValidateDecision(
  rawOutput: unknown
): DecisionValidationResult {
  let candidate: unknown = rawOutput;

  if (typeof rawOutput === "string") {
    const trimmed = rawOutput.trim();
    if (trimmed.length === 0) {
      return {
        success: false,
        code: "MALFORMED_JSON",
        message: "Model returned an empty response",
        issues: ["response must be a non-empty JSON object"],
      };
    }

    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return {
        success: false,
        code: "MALFORMED_JSON",
        message: "Model response is not valid JSON",
        issues: ["invalid JSON syntax"],
      };
    }
  }

  if (
    typeof candidate !== "object" ||
    candidate === null ||
    Array.isArray(candidate)
  ) {
    return {
      success: false,
      code: "INVALID_DECISION",
      message: "Model decision must be a JSON object",
      issues: ["expected a JSON object"],
    };
  }

  const parsed = agentDecisionSchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "decision"}: ${issue.message}`
    );

    return {
      success: false,
      code: "INVALID_DECISION",
      message: "Model decision failed schema validation",
      issues,
    };
  }

  return {
    success: true,
    decision: parsed.data,
  };
}

export function validateAgentDecision(rawOutput: unknown): AgentDecision {
  const result = parseAndValidateDecision(rawOutput);

  if (!result.success) {
    throw new DecisionValidationError(
      result.message,
      result.code,
      result.issues
    );
  }

  return result.decision;
}
