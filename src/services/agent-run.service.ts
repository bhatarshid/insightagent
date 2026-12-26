import type { AgentDecision } from "../agent/decisions/agent-decision.schema.js";
import { createAgentGraph } from "../agent/graph/agent-graph.js";
import type { AgentTools } from "../agent/nodes/agent-nodes.js";
import {
  createInitialAgentState,
  type AgentState,
} from "../agent/state/agent-state.js";
import {
  createExecutionContext,
  type ExecutionBudgetConfig,
} from "../common/types/execution-context.js";
import type { LLMProvider } from "../infrastructure/llm/llm.types.js";
import type { AgentDecisionRepository } from "../repositories/agent-decision.repository.js";
import type {
  AgentRunRecord,
  AgentRunRepository,
} from "../repositories/agent-run.repository.js";
import type { EvidenceRecord } from "../repositories/evidence.repository.js";
import type { ToolExecutionRepository } from "../repositories/tool-execution.repository.js";
import type { ConversationContextLoader } from "./conversation-context.loader.js";
import type { TrustedIdentity } from "./conversation.service.js";
import type { EvidenceFindingService } from "./evidence-finding.service.js";

export interface RunAgentInput {
  auth: TrustedIdentity;
  conversationId: string;
  userMessageId: string;
  userQuestion: string;
  budget: ExecutionBudgetConfig;
}

export interface RunAgentResult {
  agentRun: AgentRunRecord;
  finalState: AgentState;
  persistedEvidence: EvidenceRecord[];
}

export interface AgentRunServiceDependencies {
  llmProvider: LLMProvider;
  tools: AgentTools;
  contextLoader: Pick<ConversationContextLoader, "loadContext">;
  agentRunRepository: Pick<AgentRunRepository, "create" | "complete">;
  agentDecisionRepository: Pick<AgentDecisionRepository, "create">;
  toolExecutionRepository: Pick<ToolExecutionRepository, "create">;
  evidenceFindingService: Pick<EvidenceFindingService, "recordEvidence">;
}

function mapFinalRunStatus(
  state: AgentState
): "completed" | "needs_clarification" | "stopped" | "failed" {
  if (state.status === "needs_clarification") {
    return "needs_clarification";
  }
  if (state.status === "stopped") {
    return "stopped";
  }
  if (state.status === "failed") {
    return "failed";
  }
  return "completed";
}

export class AgentRunService {
  private readonly deps: AgentRunServiceDependencies;

  constructor(deps: AgentRunServiceDependencies) {
    this.deps = deps;
  }

  public async executeRun(input: RunAgentInput): Promise<RunAgentResult> {
    const context = await this.deps.contextLoader.loadContext(
      input.auth,
      input.conversationId,
      input.userMessageId
    );

    const agentRun = await this.deps.agentRunRepository.create({
      conversationId: input.conversationId,
      userMessageId: input.userMessageId,
    });

    const executionContext = createExecutionContext(input.auth, input.budget);
    const capturedDecisions: AgentDecision[] = [];

    const recordingProvider: LLMProvider = {
      providerName: this.deps.llmProvider.providerName,
      generateDecision: async (request) => {
        const response = await this.deps.llmProvider.generateDecision(request);
        capturedDecisions.push(response.decision);
        return response;
      },
    };

    const graph = createAgentGraph({
      llmProvider: recordingProvider,
      tools: this.deps.tools,
      executionContext,
    });

    const initialState = createInitialAgentState(
      input.userQuestion,
      context.messages
    );
    const finalState = await graph.invoke(initialState);

    const persistedEvidence: EvidenceRecord[] = [];
    let toolResultCursor = 0;

    for (let i = 0; i < capturedDecisions.length; i += 1) {
      const decision = capturedDecisions[i]!;
      const decisionRecord = await this.deps.agentDecisionRepository.create({
        agentRunId: agentRun.id,
        stepNumber: i + 1,
        action: decision.action,
        decisionData: decision as unknown as Record<string, unknown>,
      });

      if (decision.action !== "tool_call") {
        continue;
      }

      for (const _call of decision.toolCalls) {
        const toolResult = finalState.toolResults[toolResultCursor];
        if (!toolResult) {
          break;
        }
        toolResultCursor += 1;

        const executionRecord =
          await this.deps.toolExecutionRepository.create({
            agentDecisionId: decisionRecord.id,
            toolName: toolResult.toolName,
            arguments: toolResult.arguments,
            status: toolResult.status,
            result: toolResult.data ?? null,
            errorCode: toolResult.errorCode ?? null,
            errorMessage: toolResult.errorMessage ?? null,
            retryable: toolResult.retryable ?? false,
            durationMs: toolResult.durationMs,
          });

        if (toolResult.status === "success" && toolResult.data) {
          const description =
            toolResult.toolName === "execute_readonly_query"
              ? `Query returned ${typeof toolResult.data.rowCount === "number" ? toolResult.data.rowCount : 0} row(s)${toolResult.data.truncated ? " (truncated)" : ""}.`
              : `Retrieved ecommerce schema (${typeof toolResult.data.mode === "string" ? toolResult.data.mode : "schema"}).`;

          const evidenceRecord =
            await this.deps.evidenceFindingService.recordEvidence({
              agentRunId: agentRun.id,
              toolExecutionId: executionRecord.id,
              description,
              data: toolResult.data,
            });
          persistedEvidence.push(evidenceRecord);
        }
      }
    }

    const completedRun = await this.deps.agentRunRepository.complete(
      agentRun.id,
      {
        status: mapFinalRunStatus(finalState),
        investigationSummary: finalState.investigationSummary,
        currentStep: finalState.currentStep,
        queryCount: finalState.queryCount,
        stopReason: finalState.stopReason ?? null,
      }
    );

    return {
      agentRun: completedRun ?? agentRun,
      finalState,
      persistedEvidence,
    };
  }
}
