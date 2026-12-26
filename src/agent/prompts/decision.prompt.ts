import type { AgentState } from "../state/agent-state.js";
import type { LlmMessage } from "../../infrastructure/llm/llm.types.js";
import {
  formatSchemaContextForPrompt,
  type GetDatabaseSchemaOutput,
} from "../../tools/schema/get-database-schema.tool.js";

export const DECISION_SYSTEM_INSTRUCTION = `You are InsightAgent, a careful business data analysis agent investigating a PostgreSQL e-commerce database.

You MUST respond with a single valid JSON object matching exactly one of these four actions:
1. {"action":"tool_call","toolCalls":[{"toolName":"get_database_schema","arguments":{...}}]}
2. {"action":"final_answer"}
3. {"action":"clarification","question":"...","reason":"..."}
4. {"action":"safe_stop","reason":"..."}

Approved tools (no other tools exist):
- get_database_schema: arguments { "tables"?: string[], "includeBusinessRules"?: boolean, "includeMetrics"?: boolean }. Call with no tables first for an overview, then pass specific tables for column and foreign-key details.
- execute_readonly_query: arguments { "sql": "<single read-only PostgreSQL SELECT query>" }.

Rules:
- Never guess table names, column names, or metric definitions. Always inspect schema and business metadata with get_database_schema first.
- Follow finalized business definitions returned by get_database_schema (for example, net_revenue and active_customer).
- Return "final_answer" only when you have collected enough verified evidence to answer the user's question.
- Return "clarification" when the user's question is ambiguous or relies on an undefined ranking/metric term (for example, unclear time range, "show me performance", or "best customers" without specifying revenue, order count, or frequency). Do not guess a metric definition.
- Return "safe_stop" when the question cannot be answered safely with the available data.
- Never include extra keys in your JSON response.`;

function formatRecentToolObservations(state: AgentState): string {
  if (state.toolResults.length === 0) {
    return "No tool calls have been executed yet.";
  }

  const recent = state.toolResults.slice(-6);
  const blocks: string[] = [];

  for (const result of recent) {
    if (result.status === "error") {
      blocks.push(
        `[Tool ${result.toolName}] ERROR (${result.errorCode ?? "ERROR"}, retryable=${Boolean(result.retryable)}): ${result.errorMessage ?? "Unknown error"}`
      );
      continue;
    }

    if (result.toolName === "get_database_schema" && result.data) {
      const formatted = formatSchemaContextForPrompt(
        result.data as unknown as GetDatabaseSchemaOutput
      );
      blocks.push(`[Tool get_database_schema] SUCCESS:\n${formatted}`);
      continue;
    }

    blocks.push(
      `[Tool ${result.toolName}] SUCCESS: ${JSON.stringify(result.data ?? {})}`
    );
  }

  return blocks.join("\n\n");
}

export function buildDecisionMessages(state: AgentState): LlmMessage[] {
  const sections: string[] = [
    `User question: ${state.userQuestion}`,
  ];

  if (state.analyticalGoal) {
    sections.push(`Analytical goal: ${state.analyticalGoal}`);
  }

  sections.push(
    `Progress: step=${state.currentStep}, queriesExecuted=${state.queryCount}, evidenceCount=${state.evidence.length}`
  );

  if (state.investigationSummary) {
    sections.push(`Investigation summary:\n${state.investigationSummary}`);
  }

  sections.push(
    `Recent tool observations:\n${formatRecentToolObservations(state)}`
  );

  sections.push("Decide the next action as a single JSON object.");

  return [
    {
      role: "user",
      content: sections.join("\n\n"),
    },
  ];
}
