import { randomUUID } from "node:crypto";
import type { ExecutionContext } from "../../common/types/execution-context.js";
import { LlmProviderError } from "../../infrastructure/llm/llm-errors.js";
import type { LLMProvider } from "../../infrastructure/llm/llm.types.js";
import type { ExecuteReadonlyQueryResult } from "../../tools/database/execute-readonly-query.tool.js";
import type { GetDatabaseSchemaResult } from "../../tools/schema/get-database-schema.tool.js";
import { APPROVED_TOOL_NAMES } from "../decisions/agent-decision.schema.js";
import { parseAndValidateDecision } from "../decisions/decision-validator.js";
import {
  buildDecisionMessages,
  DECISION_SYSTEM_INSTRUCTION,
} from "../prompts/decision.prompt.js";
import type { AgentState, AgentStateUpdate } from "../state/agent-state.js";
import type {
  Evidence,
  QueryMetadata,
  ToolResult,
} from "../state/agent-state.types.js";

export interface AgentTools {
  getDatabaseSchema: {
    execute(args: unknown): Promise<GetDatabaseSchemaResult>;
  };
  executeReadonlyQuery: {
    execute(args: unknown): Promise<ExecuteReadonlyQueryResult>;
  };
}

export interface AgentNodeDependencies {
  llmProvider: LLMProvider;
  tools: AgentTools;
  executionContext: ExecutionContext;
  now?: () => number;
}

const APPROVED_TOOL_SET = new Set<string>(APPROVED_TOOL_NAMES);

export function createAgentNodes(deps: AgentNodeDependencies) {
  const now = deps.now ?? Date.now;
  const { executionContext, llmProvider, tools } = deps;

  return {
    async decideNextAction(state: AgentState): Promise<AgentStateUpdate> {
      if (now() >= executionContext.deadlineAt) {
        return {
          status: "stopped",
          stopReason: "Execution time budget exhausted",
          pendingToolCalls: [],
        };
      }

      if (state.currentStep >= executionContext.maxAgentSteps) {
        return {
          status: "stopped",
          stopReason: "Maximum agent steps reached",
          pendingToolCalls: [],
        };
      }

      const nextStep = state.currentStep + 1;

      try {
        const response = await llmProvider.generateDecision({
          systemInstruction: DECISION_SYSTEM_INSTRUCTION,
          messages: buildDecisionMessages(state),
        });

        const validation = parseAndValidateDecision(response.decision);
        if (!validation.success) {
          return {
            currentStep: nextStep,
            status: "failed",
            stopReason: "Model returned an invalid decision",
            pendingToolCalls: [],
          };
        }

        const decision = validation.decision;

        if (decision.action === "clarification") {
          return {
            currentStep: nextStep,
            currentDecision: decision,
            status: "needs_clarification",
            clarificationRequest: {
              question: decision.question,
              reason: decision.reason,
            },
            pendingToolCalls: [],
          };
        }

        if (decision.action === "safe_stop") {
          return {
            currentStep: nextStep,
            currentDecision: decision,
            status: "stopped",
            stopReason: decision.reason,
            pendingToolCalls: [],
          };
        }

        return {
          currentStep: nextStep,
          currentDecision: decision,
          status: "running",
        };
      } catch (error) {
        const message =
          error instanceof LlmProviderError
            ? error.message
            : "Agent decision step failed";

        return {
          currentStep: nextStep,
          status: "failed",
          stopReason: message,
          pendingToolCalls: [],
        };
      }
    },

    async validateToolCalls(state: AgentState): Promise<AgentStateUpdate> {
      if (now() >= executionContext.deadlineAt) {
        return {
          status: "stopped",
          stopReason: "Execution time budget exhausted",
          pendingToolCalls: [],
        };
      }

      const decision = state.currentDecision;
      if (!decision || decision.action !== "tool_call") {
        return { pendingToolCalls: [] };
      }

      for (const call of decision.toolCalls) {
        if (!APPROVED_TOOL_SET.has(call.toolName)) {
          return {
            status: "stopped",
            stopReason: `Requested tool is not approved: ${call.toolName}`,
            pendingToolCalls: [],
          };
        }
      }

      const requestedQueryCount = decision.toolCalls.filter(
        (call) => call.toolName === "execute_readonly_query"
      ).length;

      if (
        state.queryCount + requestedQueryCount >
        executionContext.maxDatabaseQueries
      ) {
        return {
          status: "stopped",
          stopReason: "Maximum database queries reached",
          pendingToolCalls: [],
        };
      }

      return {
        pendingToolCalls: decision.toolCalls,
      };
    },

    async executeTools(state: AgentState): Promise<AgentStateUpdate> {
      const results: ToolResult[] = [];
      const executedQueries: QueryMetadata[] = [];
      let queryCountDelta = 0;

      // Execute requested tools sequentially to preserve order and determinism.
      for (const call of state.pendingToolCalls) {
        if (call.toolName === "get_database_schema") {
          const outcome = await tools.getDatabaseSchema.execute(call.arguments);
          if (outcome.status === "success") {
            results.push({
              toolName: call.toolName,
              arguments: call.arguments,
              status: "success",
              data: outcome.data as unknown as Record<string, unknown>,
              durationMs: outcome.durationMs,
            });
          } else {
            results.push({
              toolName: call.toolName,
              arguments: call.arguments,
              status: "error",
              errorCode: outcome.errorCode,
              errorMessage: outcome.errorMessage,
              retryable: outcome.retryable,
              durationMs: outcome.durationMs,
            });
          }
          continue;
        }

        if (call.toolName === "execute_readonly_query") {
          queryCountDelta += 1;
          const outcome = await tools.executeReadonlyQuery.execute(
            call.arguments
          );
          if (outcome.status === "success") {
            results.push({
              toolName: call.toolName,
              arguments: call.arguments,
              status: "success",
              data: outcome.data as unknown as Record<string, unknown>,
              durationMs: outcome.durationMs,
            });
            executedQueries.push({
              sql:
                typeof call.arguments.sql === "string"
                  ? call.arguments.sql
                  : "",
              referencedTables: outcome.data.referencedTables,
              rowCount: outcome.data.rowCount,
              truncated: outcome.data.truncated,
              durationMs: outcome.durationMs,
            });
          } else {
            results.push({
              toolName: call.toolName,
              arguments: call.arguments,
              status: "error",
              errorCode: outcome.errorCode,
              errorMessage: outcome.errorMessage,
              retryable: outcome.retryable,
              durationMs: outcome.durationMs,
            });
          }
        }
      }

      return {
        toolResults: results,
        executedQueries,
        queryCount: state.queryCount + queryCountDelta,
        pendingToolCalls: [],
      };
    },

    async observeResults(state: AgentState): Promise<AgentStateUpdate> {
      const latestCount =
        state.currentDecision?.action === "tool_call"
          ? state.currentDecision.toolCalls.length
          : 0;
      const latestResults =
        latestCount > 0 ? state.toolResults.slice(-latestCount) : [];

      const newEvidence: Evidence[] = [];
      const summaryLines: string[] = [];

      for (const result of latestResults) {
        if (result.status === "error") {
          summaryLines.push(
            `- ${result.toolName} failed (${result.errorCode ?? "ERROR"}).`
          );
          continue;
        }

        if (result.toolName === "execute_readonly_query" && result.data) {
          const rowCount =
            typeof result.data.rowCount === "number"
              ? result.data.rowCount
              : 0;
          const truncated = Boolean(result.data.truncated);
          newEvidence.push({
            id: randomUUID(),
            toolName: result.toolName,
            description: `Query returned ${rowCount} row(s)${truncated ? " (truncated)" : ""}.`,
            data: result.data,
          });
          summaryLines.push(
            `- execute_readonly_query returned ${rowCount} row(s)${truncated ? " (truncated)" : ""}.`
          );
          continue;
        }

        if (result.toolName === "get_database_schema" && result.data) {
          const mode =
            typeof result.data.mode === "string" ? result.data.mode : "schema";
          newEvidence.push({
            id: randomUUID(),
            toolName: result.toolName,
            description: `Retrieved ecommerce schema (${mode}).`,
            data: result.data,
          });
          summaryLines.push(
            `- get_database_schema retrieved ${mode} metadata.`
          );
        }
      }

      const previousSummary = state.investigationSummary.trim();
      const stepHeader = `Step ${state.currentStep}:`;
      const stepBlock =
        summaryLines.length > 0
          ? `${stepHeader}\n${summaryLines.join("\n")}`
          : `${stepHeader} no new tool observations.`;

      return {
        evidence: newEvidence,
        investigationSummary: previousSummary
          ? `${previousSummary}\n${stepBlock}`
          : stepBlock,
      };
    },
  };
}
