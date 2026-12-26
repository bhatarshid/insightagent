import type { AgentDecision } from "../../agent/decisions/agent-decision.schema.js";

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GenerateDecisionRequest {
  systemInstruction: string;
  messages: LlmMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface GenerateDecisionResponse {
  decision: AgentDecision;
  model: string;
  usage?: TokenUsage;
}

export interface GenerateTextRequest {
  systemInstruction: string;
  messages: LlmMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface GenerateTextResponse {
  text: string;
  model: string;
  usage?: TokenUsage;
}

export interface LLMProvider {
  readonly providerName: string;
  generateDecision(
    request: GenerateDecisionRequest
  ): Promise<GenerateDecisionResponse>;
  generateText?(request: GenerateTextRequest): Promise<GenerateTextResponse>;
}
