import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type UserStatus = "active" | "inactive";

export interface UserRecord {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  role: string;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  tenantId: string;
  email: string;
  displayName: string;
  role: string;
  status?: UserStatus;
}

interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  display_name: string;
  role: string;
  status: UserStatus;
  created_at: Date;
  updated_at: Date;
}

const USER_COLUMNS =
  "id, tenant_id, email, display_name, role, status, created_at, updated_at";

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class UserRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateUserInput): Promise<UserRecord> {
    const result = await this.db.query<UserRow>(
      `INSERT INTO app.users (tenant_id, email, display_name, role, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${USER_COLUMNS}`,
      [
        input.tenantId,
        input.email,
        input.displayName,
        input.role,
        input.status ?? "active",
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert user record");
    }

    return mapUserRow(row);
  }

  public async findById(
    id: string,
    tenantId: string
  ): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      `SELECT ${USER_COLUMNS}
       FROM app.users
       WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );

    const row = result.rows[0];
    return row ? mapUserRow(row) : null;
  }

  public async findByTenantAndEmail(
    tenantId: string,
    email: string
  ): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      `SELECT ${USER_COLUMNS}
       FROM app.users
       WHERE tenant_id = $1 AND email = $2`,
      [tenantId, email]
    );

    const row = result.rows[0];
    return row ? mapUserRow(row) : null;
  }

  public async updateStatus(
    id: string,
    tenantId: string,
    status: UserStatus
  ): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      `UPDATE app.users
       SET status = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING ${USER_COLUMNS}`,
      [id, tenantId, status]
    );

    const row = result.rows[0];
    return row ? mapUserRow(row) : null;
  }
}
