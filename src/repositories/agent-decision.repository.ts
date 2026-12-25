import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type AgentDecisionAction =
  | "tool_call"
  | "final_answer"
  | "clarification"
  | "safe_stop";

export interface AgentDecisionRecord {
  id: string;
  agentRunId: string;
  stepNumber: number;
  action: AgentDecisionAction;
  decisionData: Record<string, unknown>;
  createdAt: Date;
}

export interface CreateAgentDecisionInput {
  agentRunId: string;
  stepNumber: number;
  action: AgentDecisionAction;
  decisionData: Record<string, unknown>;
}

interface AgentDecisionRow {
  id: string;
  agent_run_id: string;
  step_number: number;
  action: AgentDecisionAction;
  decision_data: Record<string, unknown>;
  created_at: Date;
}

const AGENT_DECISION_COLUMNS =
  "id, agent_run_id, step_number, action, decision_data, created_at";

function mapAgentDecisionRow(row: AgentDecisionRow): AgentDecisionRecord {
  return {
    id: row.id,
    agentRunId: row.agent_run_id,
    stepNumber: row.step_number,
    action: row.action,
    decisionData: row.decision_data,
    createdAt: row.created_at,
  };
}

export class AgentDecisionRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(
    input: CreateAgentDecisionInput
  ): Promise<AgentDecisionRecord> {
    const result = await this.db.query<AgentDecisionRow>(
      `INSERT INTO app.agent_decisions (agent_run_id, step_number, action, decision_data)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING ${AGENT_DECISION_COLUMNS}`,
      [
        input.agentRunId,
        input.stepNumber,
        input.action,
        JSON.stringify(input.decisionData),
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert agent_decision record");
    }

    return mapAgentDecisionRow(row);
  }

  public async findById(id: string): Promise<AgentDecisionRecord | null> {
    const result = await this.db.query<AgentDecisionRow>(
      `SELECT ${AGENT_DECISION_COLUMNS}
       FROM app.agent_decisions
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapAgentDecisionRow(row) : null;
  }

  public async listByAgentRun(
    agentRunId: string
  ): Promise<AgentDecisionRecord[]> {
    const result = await this.db.query<AgentDecisionRow>(
      `SELECT ${AGENT_DECISION_COLUMNS}
       FROM app.agent_decisions
       WHERE agent_run_id = $1
       ORDER BY step_number ASC`,
      [agentRunId]
    );

    return result.rows.map(mapAgentDecisionRow);
  }
}
