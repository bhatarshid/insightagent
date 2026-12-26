import { Annotation } from "@langchain/langgraph";
import type {
  AgentDecision,
  ToolCallRequest,
} from "../decisions/agent-decision.schema.js";
import type {
  AgentMessage,
  AgentStatus,
  ClarificationRequest,
  Evidence,
  Finding,
  QueryMetadata,
  ToolResult,
} from "./agent-state.types.js";

function appendReducer<T>(current: T[], update: T[] | T): T[] {
  return Array.isArray(update) ? [...current, ...update] : [...current, update];
}

function overwriteReducer<T>(_current: T, update: T): T {
  return update;
}

export const AgentStateAnnotation = Annotation.Root({
  userQuestion: Annotation<string>({
    reducer: overwriteReducer,
    default: () => "",
  }),
  analyticalGoal: Annotation<string | undefined>({
    reducer: overwriteReducer,
    default: () => undefined,
  }),
  messages: Annotation<AgentMessage[]>({
    reducer: appendReducer,
    default: () => [],
  }),
  investigationSummary: Annotation<string>({
    reducer: overwriteReducer,
    default: () => "",
  }),
  findings: Annotation<Finding[]>({
    reducer: appendReducer,
    default: () => [],
  }),
  evidence: Annotation<Evidence[]>({
    reducer: appendReducer,
    default: () => [],
  }),
  toolResults: Annotation<ToolResult[]>({
    reducer: appendReducer,
    default: () => [],
  }),
  executedQueries: Annotation<QueryMetadata[]>({
    reducer: appendReducer,
    default: () => [],
  }),
  pendingToolCalls: Annotation<ToolCallRequest[]>({
    reducer: overwriteReducer,
    default: () => [],
  }),
  currentDecision: Annotation<AgentDecision | undefined>({
    reducer: overwriteReducer,
    default: () => undefined,
  }),
  status: Annotation<AgentStatus>({
    reducer: overwriteReducer,
    default: () => "running",
  }),
  currentStep: Annotation<number>({
    reducer: overwriteReducer,
    default: () => 0,
  }),
  queryCount: Annotation<number>({
    reducer: overwriteReducer,
    default: () => 0,
  }),
  stopReason: Annotation<string | undefined>({
    reducer: overwriteReducer,
    default: () => undefined,
  }),
  clarificationRequest: Annotation<ClarificationRequest | undefined>({
    reducer: overwriteReducer,
    default: () => undefined,
  }),
  finalAnswer: Annotation<string | undefined>({
    reducer: overwriteReducer,
    default: () => undefined,
  }),
});

export type AgentState = typeof AgentStateAnnotation.State;
export type AgentStateUpdate = typeof AgentStateAnnotation.Update;

export function createInitialAgentState(
  userQuestion: string,
  history: AgentMessage[] = []
): AgentState {
  return {
    userQuestion,
    analyticalGoal: undefined,
    messages: [
      ...history,
      {
        role: "user",
        content: userQuestion,
      },
    ],
    investigationSummary: "",
    findings: [],
    evidence: [],
    toolResults: [],
    executedQueries: [],
    pendingToolCalls: [],
    currentDecision: undefined,
    status: "running",
    currentStep: 0,
    queryCount: 0,
    stopReason: undefined,
    clarificationRequest: undefined,
    finalAnswer: undefined,
  };
}
