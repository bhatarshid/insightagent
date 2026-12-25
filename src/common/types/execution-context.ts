import type { AuthTokenPayload } from "../auth/jwt.js";

export interface ExecutionContext {
  userId: string;
  tenantId: string;
  maxAgentSteps: number;
  maxDatabaseQueries: number;
  deadlineAt: number;
}

export interface ExecutionBudgetConfig {
  maxAgentSteps: number;
  maxDatabaseQueries: number;
  timeoutMs: number;
}

export function createExecutionContext(
  auth: AuthTokenPayload,
  budget: ExecutionBudgetConfig,
  nowMs: number = Date.now()
): ExecutionContext {
  return {
    userId: auth.userId,
    tenantId: auth.tenantId,
    maxAgentSteps: budget.maxAgentSteps,
    maxDatabaseQueries: budget.maxDatabaseQueries,
    deadlineAt: nowMs + budget.timeoutMs,
  };
}
