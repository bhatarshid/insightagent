import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export interface EvidenceRecord {
  id: string;
  agentRunId: string;
  toolExecutionId: string;
  description: string;
  data: Record<string, unknown>;
  createdAt: Date;
}

export interface CreateEvidenceInput {
  agentRunId: string;
  toolExecutionId: string;
  description: string;
  data: Record<string, unknown>;
}

interface EvidenceRow {
  id: string;
  agent_run_id: string;
  tool_execution_id: string;
  description: string;
  data: Record<string, unknown>;
  created_at: Date;
}

const EVIDENCE_COLUMNS =
  "id, agent_run_id, tool_execution_id, description, data, created_at";

function mapEvidenceRow(row: EvidenceRow): EvidenceRecord {
  return {
    id: row.id,
    agentRunId: row.agent_run_id,
    toolExecutionId: row.tool_execution_id,
    description: row.description,
    data: row.data,
    createdAt: row.created_at,
  };
}

export class EvidenceRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateEvidenceInput): Promise<EvidenceRecord> {
    const result = await this.db.query<EvidenceRow>(
      `INSERT INTO app.evidence (agent_run_id, tool_execution_id, description, data)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING ${EVIDENCE_COLUMNS}`,
      [
        input.agentRunId,
        input.toolExecutionId,
        input.description,
        JSON.stringify(input.data),
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert evidence record");
    }

    return mapEvidenceRow(row);
  }

  public async findById(id: string): Promise<EvidenceRecord | null> {
    const result = await this.db.query<EvidenceRow>(
      `SELECT ${EVIDENCE_COLUMNS}
       FROM app.evidence
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapEvidenceRow(row) : null;
  }

  public async listByAgentRun(agentRunId: string): Promise<EvidenceRecord[]> {
    const result = await this.db.query<EvidenceRow>(
      `SELECT ${EVIDENCE_COLUMNS}
       FROM app.evidence
       WHERE agent_run_id = $1
       ORDER BY created_at ASC`,
      [agentRunId]
    );

    return result.rows.map(mapEvidenceRow);
  }
}
