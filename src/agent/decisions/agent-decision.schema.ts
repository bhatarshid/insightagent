import { z } from "zod";

export const APPROVED_TOOL_NAMES = [
  "get_database_schema",
  "execute_readonly_query",
] as const;

export const approvedToolNameSchema = z.enum(APPROVED_TOOL_NAMES);

export const toolCallRequestSchema = z
  .object({
    toolName: approvedToolNameSchema,
    arguments: z.record(z.string(), z.unknown()),
  })
  .strict();

export const toolCallDecisionSchema = z
  .object({
    action: z.literal("tool_call"),
    toolCalls: z.array(toolCallRequestSchema).min(1),
  })
  .strict();

export const finalAnswerDecisionSchema = z
  .object({
    action: z.literal("final_answer"),
  })
  .strict();

export const clarificationDecisionSchema = z
  .object({
    action: z.literal("clarification"),
    question: z.string().trim().min(1),
    reason: z.string().trim().min(1),
  })
  .strict();

export const safeStopDecisionSchema = z
  .object({
    action: z.literal("safe_stop"),
    reason: z.string().trim().min(1),
  })
  .strict();

export const agentDecisionSchema = z.discriminatedUnion("action", [
  toolCallDecisionSchema,
  finalAnswerDecisionSchema,
  clarificationDecisionSchema,
  safeStopDecisionSchema,
]);

export type ApprovedToolName = z.infer<typeof approvedToolNameSchema>;
export type ToolCallRequest = z.infer<typeof toolCallRequestSchema>;
export type AgentDecision = z.infer<typeof agentDecisionSchema>;
