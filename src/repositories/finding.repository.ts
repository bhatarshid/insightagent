import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type FindingType =
  | "fact"
  | "interpretation"
  | "assumption"
  | "limitation";

export interface FindingRecord {
  id: string;
  agentRunId: string;
  type: FindingType;
  statement: string;
  createdAt: Date;
}

export interface CreateFindingInput {
  agentRunId: string;
  type: FindingType;
  statement: string;
}

interface FindingRow {
  id: string;
  agent_run_id: string;
  type: FindingType;
  statement: string;
  created_at: Date;
}

const FINDING_COLUMNS = "id, agent_run_id, type, statement, created_at";

function mapFindingRow(row: FindingRow): FindingRecord {
  return {
    id: row.id,
    agentRunId: row.agent_run_id,
    type: row.type,
    statement: row.statement,
    createdAt: row.created_at,
  };
}

export class FindingRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateFindingInput): Promise<FindingRecord> {
    const result = await this.db.query<FindingRow>(
      `INSERT INTO app.findings (agent_run_id, type, statement)
       VALUES ($1, $2, $3)
       RETURNING ${FINDING_COLUMNS}`,
      [input.agentRunId, input.type, input.statement]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert finding record");
    }

    return mapFindingRow(row);
  }

  public async findById(id: string): Promise<FindingRecord | null> {
    const result = await this.db.query<FindingRow>(
      `SELECT ${FINDING_COLUMNS}
       FROM app.findings
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapFindingRow(row) : null;
  }

  public async listByAgentRun(agentRunId: string): Promise<FindingRecord[]> {
    const result = await this.db.query<FindingRow>(
      `SELECT ${FINDING_COLUMNS}
       FROM app.findings
       WHERE agent_run_id = $1
       ORDER BY created_at ASC`,
      [agentRunId]
    );

    return result.rows.map(mapFindingRow);
  }
}
