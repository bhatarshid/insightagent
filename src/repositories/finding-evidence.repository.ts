import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export interface FindingEvidenceRecord {
  findingId: string;
  evidenceId: string;
}

interface FindingEvidenceRow {
  finding_id: string;
  evidence_id: string;
}

export class FindingEvidenceRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async link(
    findingId: string,
    evidenceId: string
  ): Promise<FindingEvidenceRecord> {
    const result = await this.db.query<FindingEvidenceRow>(
      `INSERT INTO app.finding_evidence (finding_id, evidence_id)
       VALUES ($1, $2)
       ON CONFLICT (finding_id, evidence_id) DO NOTHING
       RETURNING finding_id, evidence_id`,
      [findingId, evidenceId]
    );

    const row = result.rows[0];
    return {
      findingId: row?.finding_id ?? findingId,
      evidenceId: row?.evidence_id ?? evidenceId,
    };
  }

  public async listEvidenceIdsByFinding(findingId: string): Promise<string[]> {
    const result = await this.db.query<{ evidence_id: string }>(
      `SELECT evidence_id
       FROM app.finding_evidence
       WHERE finding_id = $1`,
      [findingId]
    );

    return result.rows.map((row) => row.evidence_id);
  }

  public async listFindingIdsByEvidence(evidenceId: string): Promise<string[]> {
    const result = await this.db.query<{ finding_id: string }>(
      `SELECT finding_id
       FROM app.finding_evidence
       WHERE evidence_id = $1`,
      [evidenceId]
    );

    return result.rows.map((row) => row.finding_id);
  }
}
