import type { AgentState } from "../agent/state/agent-state.js";
import type { EvidenceRecord } from "../repositories/evidence.repository.js";
import type { LLMProvider } from "../infrastructure/llm/llm.types.js";

export const FINALIZER_SYSTEM_INSTRUCTION = `You are InsightAgent's response writer.
Write a clear, concise, evidence-backed answer to the user's business question using ONLY the verified investigation evidence provided.

Rules:
- Present key numerical results accurately.
- Never invent numbers, dates, categories, or explanations not supported by the evidence.
- Clearly distinguish facts from interpretations.
- Explicitly disclose assumptions, limitations, truncated results, and any partial investigation.
- If the investigation stopped early, state clearly what could and could not be determined.`;

export interface FinalizeInput {
  userQuestion: string;
  finalState: AgentState;
  persistedEvidence: EvidenceRecord[];
}

export interface FinalizedResponse {
  content: string;
  responseType: "answer" | "partial_answer" | "clarification" | "safe_stop" | "error";
  metadata: Record<string, unknown>;
}

export interface FinalizerServiceDependencies {
  llmProvider: Pick<LLMProvider, "generateText">;
}

function buildFinalizerPrompt(
  input: FinalizeInput,
  isPartial: boolean
): string {
  const evidenceBlocks = input.persistedEvidence.map((item, idx) => {
    return `Evidence ${idx + 1} (id=${item.id}): ${item.description}\nData: ${JSON.stringify(item.data)}`;
  });

  const sections: string[] = [
    `User question: ${input.userQuestion}`,
  ];

  if (input.finalState.investigationSummary) {
    sections.push(
      `Investigation summary:\n${input.finalState.investigationSummary}`
    );
  }

  if (isPartial && input.finalState.stopReason) {
    sections.push(
      `IMPORTANT: Investigation stopped early. Reason: ${input.finalState.stopReason}. Explicitly disclose this limitation.`
    );
  }

  sections.push(
    evidenceBlocks.length > 0
      ? `Verified evidence:\n${evidenceBlocks.join("\n\n")}`
      : "Verified evidence: None collected."
  );

  return sections.join("\n\n");
}

export class FinalizerService {
  private readonly llmProvider: FinalizerServiceDependencies["llmProvider"];

  constructor(deps: FinalizerServiceDependencies) {
    this.llmProvider = deps.llmProvider;
  }

  public async finalize(input: FinalizeInput): Promise<FinalizedResponse> {
    const { finalState, persistedEvidence } = input;

    if (finalState.status === "needs_clarification") {
      const question =
        finalState.clarificationRequest?.question ??
        "Could you clarify your question so I can analyze the right data?";
      const reason = finalState.clarificationRequest?.reason;

      return {
        content: question,
        responseType: "clarification",
        metadata: {
          ...(reason ? { reason } : {}),
        },
      };
    }

    if (finalState.status === "failed") {
      return {
        content:
          "I could not complete the analysis due to an unexpected processing failure. Please try again.",
        responseType: "error",
        metadata: {
          ...(finalState.stopReason ? { stopReason: finalState.stopReason } : {}),
        },
      };
    }

    const isPartial = finalState.status === "stopped";

    if (isPartial && persistedEvidence.length === 0) {
      const reason =
        finalState.stopReason ?? "the investigation could not continue safely";
      return {
        content: `I stopped the investigation without producing an answer because: ${reason}.`,
        responseType: "safe_stop",
        metadata: {
          stopReason: reason,
          evidenceCount: 0,
        },
      };
    }

    if (!this.llmProvider.generateText) {
      return {
        content:
          finalState.investigationSummary ||
          `Investigation finished with ${persistedEvidence.length} evidence record(s).`,
        responseType: isPartial ? "partial_answer" : "answer",
        metadata: {
          evidenceCount: persistedEvidence.length,
          ...(isPartial && finalState.stopReason
            ? { stopReason: finalState.stopReason }
            : {}),
        },
      };
    }

    try {
      const response = await this.llmProvider.generateText({
        systemInstruction: FINALIZER_SYSTEM_INSTRUCTION,
        messages: [
          {
            role: "user",
            content: buildFinalizerPrompt(input, isPartial),
          },
        ],
        temperature: 0.2,
      });

      return {
        content: response.text,
        responseType: isPartial ? "partial_answer" : "answer",
        metadata: {
          model: response.model,
          evidenceCount: persistedEvidence.length,
          ...(response.usage ? { usage: response.usage } : {}),
          ...(isPartial && finalState.stopReason
            ? { stopReason: finalState.stopReason }
            : {}),
        },
      };
    } catch {
      const fallback = isPartial
        ? `Investigation stopped early (${finalState.stopReason ?? "limit reached"}). ${persistedEvidence.length} evidence record(s) were collected, but final answer formatting failed.`
        : `Investigation completed with ${persistedEvidence.length} evidence record(s), but final answer formatting failed.`;

      return {
        content: fallback,
        responseType: isPartial ? "partial_answer" : "answer",
        metadata: {
          evidenceCount: persistedEvidence.length,
          finalizerFallback: true,
        },
      };
    }
  }
}
