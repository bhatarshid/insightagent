import type { ExecutionBudgetConfig } from "../common/types/execution-context.js";
import type { AgentRunRepository } from "../repositories/agent-run.repository.js";
import type {
  MessageRecord,
  MessageRepository,
} from "../repositories/message.repository.js";
import type { AgentRunService } from "./agent-run.service.js";
import type {
  ConversationService,
  TrustedIdentity,
} from "./conversation.service.js";
import type { FinalizerService } from "./finalizer.service.js";

export interface SendMessageResult {
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
  run: {
    id: string;
    status: "completed" | "needs_clarification" | "stopped" | "failed";
    stepCount: number;
    queryCount: number;
    stopReason: string | null;
    evidenceCount: number;
    responseType: string;
  };
}

export interface AgentMessageServiceDependencies {
  conversationService: Pick<ConversationService, "addUserMessage">;
  messageRepository: Pick<MessageRepository, "create">;
  agentRunRepository: Pick<AgentRunRepository, "complete">;
  agentRunService: Pick<AgentRunService, "executeRun">;
  finalizerService: Pick<FinalizerService, "finalize">;
  budget: ExecutionBudgetConfig;
}

export class AgentMessageService {
  private readonly deps: AgentMessageServiceDependencies;

  constructor(deps: AgentMessageServiceDependencies) {
    this.deps = deps;
  }

  public async handleUserMessage(
    auth: TrustedIdentity,
    conversationId: string,
    content: string
  ): Promise<SendMessageResult> {
    const userMessage = await this.deps.conversationService.addUserMessage(
      auth,
      conversationId,
      content
    );

    const runResult = await this.deps.agentRunService.executeRun({
      auth,
      conversationId,
      userMessageId: userMessage.id,
      userQuestion: content,
      budget: this.deps.budget,
    });

    const finalized = await this.deps.finalizerService.finalize({
      userQuestion: content,
      finalState: runResult.finalState,
      persistedEvidence: runResult.persistedEvidence,
    });

    const assistantMessage = await this.deps.messageRepository.create({
      conversationId,
      role: "assistant",
      content: finalized.content,
      metadata: {
        agentRunId: runResult.agentRun.id,
        responseType: finalized.responseType,
        ...finalized.metadata,
      },
    });

    const completedRun = await this.deps.agentRunRepository.complete(
      runResult.agentRun.id,
      {
        status: runResult.agentRun.status as Exclude<
          typeof runResult.agentRun.status,
          "running"
        >,
        assistantMessageId: assistantMessage.id,
        investigationSummary: runResult.finalState.investigationSummary,
        currentStep: runResult.finalState.currentStep,
        queryCount: runResult.finalState.queryCount,
        stopReason: runResult.finalState.stopReason ?? null,
      }
    );

    const finalRun = completedRun ?? runResult.agentRun;

    return {
      userMessage,
      assistantMessage,
      run: {
        id: finalRun.id,
        status: finalRun.status as SendMessageResult["run"]["status"],
        stepCount: finalRun.currentStep,
        queryCount: finalRun.queryCount,
        stopReason: finalRun.stopReason,
        evidenceCount: runResult.persistedEvidence.length,
        responseType: finalized.responseType,
      },
    };
  }
}
