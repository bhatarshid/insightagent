import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type ToolExecutionStatus = "success" | "error";

export interface ToolExecutionRecord {
  id: string;
  agentDecisionId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  status: ToolExecutionStatus;
  result: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryable: boolean;
  durationMs: number;
  createdAt: Date;
}

export interface CreateToolExecutionInput {
  agentDecisionId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  status: ToolExecutionStatus;
  result?: Record<string, unknown> | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  retryable?: boolean;
  durationMs: number;
}

interface ToolExecutionRow {
  id: string;
  agent_decision_id: string;
  tool_name: string;
  arguments: Record<string, unknown>;
  status: ToolExecutionStatus;
  result: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  retryable: boolean;
  duration_ms: number;
  created_at: Date;
}

const TOOL_EXECUTION_COLUMNS =
  "id, agent_decision_id, tool_name, arguments, status, result, error_code, error_message, retryable, duration_ms, created_at";

function mapToolExecutionRow(row: ToolExecutionRow): ToolExecutionRecord {
  return {
    id: row.id,
    agentDecisionId: row.agent_decision_id,
    toolName: row.tool_name,
    arguments: row.arguments,
    status: row.status,
    result: row.result,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    retryable: row.retryable,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

export class ToolExecutionRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(
    input: CreateToolExecutionInput
  ): Promise<ToolExecutionRecord> {
    const result = await this.db.query<ToolExecutionRow>(
      `INSERT INTO app.tool_executions (
         agent_decision_id,
         tool_name,
         arguments,
         status,
         result,
         error_code,
         error_message,
         retryable,
         duration_ms
       )
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6, $7, $8, $9)
       RETURNING ${TOOL_EXECUTION_COLUMNS}`,
      [
        input.agentDecisionId,
        input.toolName,
        JSON.stringify(input.arguments),
        input.status,
        input.result === undefined || input.result === null
          ? null
          : JSON.stringify(input.result),
        input.errorCode ?? null,
        input.errorMessage ?? null,
        input.retryable ?? false,
        input.durationMs,
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert tool_execution record");
    }

    return mapToolExecutionRow(row);
  }

  public async findById(id: string): Promise<ToolExecutionRecord | null> {
    const result = await this.db.query<ToolExecutionRow>(
      `SELECT ${TOOL_EXECUTION_COLUMNS}
       FROM app.tool_executions
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapToolExecutionRow(row) : null;
  }

  public async listByDecision(
    agentDecisionId: string
  ): Promise<ToolExecutionRecord[]> {
    const result = await this.db.query<ToolExecutionRow>(
      `SELECT ${TOOL_EXECUTION_COLUMNS}
       FROM app.tool_executions
       WHERE agent_decision_id = $1
       ORDER BY created_at ASC`,
      [agentDecisionId]
    );

    return result.rows.map(mapToolExecutionRow);
  }
}
