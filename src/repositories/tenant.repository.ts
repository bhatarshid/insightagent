import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type TenantStatus = "active" | "inactive";

export interface TenantRecord {
  id: string;
  name: string;
  status: TenantStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTenantInput {
  name: string;
  status?: TenantStatus;
}

interface TenantRow {
  id: string;
  name: string;
  status: TenantStatus;
  created_at: Date;
  updated_at: Date;
}

const TENANT_COLUMNS = "id, name, status, created_at, updated_at";

function mapTenantRow(row: TenantRow): TenantRecord {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TenantRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateTenantInput): Promise<TenantRecord> {
    const result = await this.db.query<TenantRow>(
      `INSERT INTO app.tenants (name, status)
       VALUES ($1, $2)
       RETURNING ${TENANT_COLUMNS}`,
      [input.name, input.status ?? "active"]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert tenant record");
    }

    return mapTenantRow(row);
  }

  public async findById(id: string): Promise<TenantRecord | null> {
    const result = await this.db.query<TenantRow>(
      `SELECT ${TENANT_COLUMNS}
       FROM app.tenants
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapTenantRow(row) : null;
  }

  public async updateStatus(
    id: string,
    status: TenantStatus
  ): Promise<TenantRecord | null> {
    const result = await this.db.query<TenantRow>(
      `UPDATE app.tenants
       SET status = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING ${TENANT_COLUMNS}`,
      [id, status]
    );

    const row = result.rows[0];
    return row ? mapTenantRow(row) : null;
  }
}
