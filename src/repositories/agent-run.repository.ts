import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type AgentRunStatus =
  | "running"
  | "completed"
  | "needs_clarification"
  | "stopped"
  | "failed";

export interface AgentRunRecord {
  id: string;
  conversationId: string;
  userMessageId: string;
  assistantMessageId: string | null;
  status: AgentRunStatus;
  analyticalGoal: string | null;
  investigationSummary: string;
  currentStep: number;
  queryCount: number;
  stopReason: string | null;
  startedAt: Date;
  completedAt: Date | null;
  createdAt: Date;
}

export interface CreateAgentRunInput {
  conversationId: string;
  userMessageId: string;
  analyticalGoal?: string | null;
}

export interface UpdateAgentRunProgressInput {
  analyticalGoal?: string | null;
  investigationSummary: string;
  currentStep: number;
  queryCount: number;
}

export interface CompleteAgentRunInput {
  status: Exclude<AgentRunStatus, "running">;
  assistantMessageId?: string | null;
  investigationSummary: string;
  currentStep: number;
  queryCount: number;
  stopReason?: string | null;
  completedAt?: Date;
}

interface AgentRunRow {
  id: string;
  conversation_id: string;
  user_message_id: string;
  assistant_message_id: string | null;
  status: AgentRunStatus;
  analytical_goal: string | null;
  investigation_summary: string;
  current_step: number;
  query_count: number;
  stop_reason: string | null;
  started_at: Date;
  completed_at: Date | null;
  created_at: Date;
}

const AGENT_RUN_COLUMNS =
  "id, conversation_id, user_message_id, assistant_message_id, status, analytical_goal, investigation_summary, current_step, query_count, stop_reason, started_at, completed_at, created_at";

function mapAgentRunRow(row: AgentRunRow): AgentRunRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userMessageId: row.user_message_id,
    assistantMessageId: row.assistant_message_id,
    status: row.status,
    analyticalGoal: row.analytical_goal,
    investigationSummary: row.investigation_summary,
    currentStep: row.current_step,
    queryCount: row.query_count,
    stopReason: row.stop_reason,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

export class AgentRunRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateAgentRunInput): Promise<AgentRunRecord> {
    const result = await this.db.query<AgentRunRow>(
      `INSERT INTO app.agent_runs (conversation_id, user_message_id, analytical_goal)
       VALUES ($1, $2, $3)
       RETURNING ${AGENT_RUN_COLUMNS}`,
      [
        input.conversationId,
        input.userMessageId,
        input.analyticalGoal ?? null,
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert agent_run record");
    }

    return mapAgentRunRow(row);
  }

  public async findById(id: string): Promise<AgentRunRecord | null> {
    const result = await this.db.query<AgentRunRow>(
      `SELECT ${AGENT_RUN_COLUMNS}
       FROM app.agent_runs
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapAgentRunRow(row) : null;
  }

  public async findByUserMessageId(
    userMessageId: string
  ): Promise<AgentRunRecord | null> {
    const result = await this.db.query<AgentRunRow>(
      `SELECT ${AGENT_RUN_COLUMNS}
       FROM app.agent_runs
       WHERE user_message_id = $1`,
      [userMessageId]
    );

    const row = result.rows[0];
    return row ? mapAgentRunRow(row) : null;
  }

  public async updateProgress(
    id: string,
    input: UpdateAgentRunProgressInput
  ): Promise<AgentRunRecord | null> {
    const result = await this.db.query<AgentRunRow>(
      `UPDATE app.agent_runs
       SET analytical_goal = COALESCE($2, analytical_goal),
           investigation_summary = $3,
           current_step = $4,
           query_count = $5
       WHERE id = $1
       RETURNING ${AGENT_RUN_COLUMNS}`,
      [
        id,
        input.analyticalGoal ?? null,
        input.investigationSummary,
        input.currentStep,
        input.queryCount,
      ]
    );

    const row = result.rows[0];
    return row ? mapAgentRunRow(row) : null;
  }

  public async complete(
    id: string,
    input: CompleteAgentRunInput
  ): Promise<AgentRunRecord | null> {
    const result = await this.db.query<AgentRunRow>(
      `UPDATE app.agent_runs
       SET status = $2,
           assistant_message_id = $3,
           investigation_summary = $4,
           current_step = $5,
           query_count = $6,
           stop_reason = $7,
           completed_at = $8
       WHERE id = $1
       RETURNING ${AGENT_RUN_COLUMNS}`,
      [
        id,
        input.status,
        input.assistantMessageId ?? null,
        input.investigationSummary,
        input.currentStep,
        input.queryCount,
        input.stopReason ?? null,
        input.completedAt ?? new Date(),
      ]
    );

    const row = result.rows[0];
    return row ? mapAgentRunRow(row) : null;
  }
}
