import type {
  ApprovedToolName,
  ToolCallRequest,
} from "../decisions/agent-decision.schema.js";
import type { LlmMessage } from "../../infrastructure/llm/llm.types.js";

export type AgentStatus =
  | "running"
  | "completed"
  | "needs_clarification"
  | "stopped"
  | "failed";

export type FindingType =
  | "fact"
  | "interpretation"
  | "assumption"
  | "limitation";

export interface Finding {
  id: string;
  type: FindingType;
  statement: string;
  evidenceIds: string[];
}

export interface Evidence {
  id: string;
  toolName: ApprovedToolName;
  description: string;
  data: Record<string, unknown>;
}

export interface ToolResult {
  toolName: ApprovedToolName;
  arguments: Record<string, unknown>;
  status: "success" | "error";
  data?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
  retryable?: boolean;
  durationMs: number;
}

export interface QueryMetadata {
  sql: string;
  referencedTables: string[];
  rowCount: number;
  truncated: boolean;
  durationMs: number;
}

export interface ClarificationRequest {
  question: string;
  reason: string;
}

export interface ValidatedToolCall extends ToolCallRequest {
  toolName: ApprovedToolName;
}

export type AgentMessage = LlmMessage;
