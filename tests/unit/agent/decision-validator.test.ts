import { describe, expect, it } from "vitest";
import {
  DecisionValidationError,
  parseAndValidateDecision,
  validateAgentDecision,
} from "../../../src/agent/decisions/decision-validator.js";

describe("agent decision validator", () => {
  it("accepts all four valid decision actions", () => {
    const toolCall = parseAndValidateDecision(
      JSON.stringify({
        action: "tool_call",
        toolCalls: [
          {
            toolName: "get_database_schema",
            arguments: { tables: ["orders"] },
          },
          {
            toolName: "execute_readonly_query",
            arguments: { sql: "SELECT COUNT(*) FROM ecommerce.orders" },
          },
        ],
      })
    );
    expect(toolCall.success).toBe(true);

    const finalAnswer = parseAndValidateDecision({ action: "final_answer" });
    expect(finalAnswer).toEqual({
      success: true,
      decision: { action: "final_answer" },
    });

    const clarification = parseAndValidateDecision({
      action: "clarification",
      question: "Which date range do you mean?",
      reason: "Time period is ambiguous",
    });
    expect(clarification.success).toBe(true);

    const safeStop = parseAndValidateDecision({
      action: "safe_stop",
      reason: "Required data is unavailable",
    });
    expect(safeStop.success).toBe(true);
  });

  it("rejects empty or malformed JSON strings", () => {
    const empty = parseAndValidateDecision("   ");
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.code).toBe("MALFORMED_JSON");
    }

    const malformed = parseAndValidateDecision("{ bad json");
    expect(malformed.success).toBe(false);
    if (!malformed.success) {
      expect(malformed.code).toBe("MALFORMED_JSON");
    }
  });

  it("rejects non-object JSON values", () => {
    for (const value of [null, 42, true, [], '"hello"']) {
      const result = parseAndValidateDecision(value);
      expect(result.success).toBe(false);
    }
  });

  it("rejects unsupported actions", () => {
    const result = parseAndValidateDecision({
      action: "execute_sql",
      sql: "DROP TABLE orders",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("INVALID_DECISION");
    }
  });

  it("rejects unknown tool names", () => {
    const result = parseAndValidateDecision({
      action: "tool_call",
      toolCalls: [
        {
          toolName: "delete_all_data",
          arguments: {},
        },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("INVALID_DECISION");
    }
  });

  it("rejects empty toolCalls array and invalid tool arguments", () => {
    const emptyCalls = parseAndValidateDecision({
      action: "tool_call",
      toolCalls: [],
    });
    expect(emptyCalls.success).toBe(false);

    const badArgs = parseAndValidateDecision({
      action: "tool_call",
      toolCalls: [
        {
          toolName: "execute_readonly_query",
          arguments: "SELECT 1",
        },
      ],
    });
    expect(badArgs.success).toBe(false);
  });

  it("rejects missing required fields and unexpected extra properties", () => {
    const missingQuestion = parseAndValidateDecision({
      action: "clarification",
      reason: "Ambiguous",
    });
    expect(missingQuestion.success).toBe(false);

    const extraField = parseAndValidateDecision({
      action: "final_answer",
      tenantId: "22222222-2222-4222-8222-222222222222",
    });
    expect(extraField.success).toBe(false);
  });

  it("throws DecisionValidationError from validateAgentDecision on invalid input", () => {
    expect(() => validateAgentDecision("{ invalid")).toThrow(
      DecisionValidationError
    );
  });
});
