import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type ConversationStatus = "active" | "archived";

export interface ConversationRecord {
  id: string;
  tenantId: string;
  userId: string;
  title: string;
  status: ConversationStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateConversationInput {
  tenantId: string;
  userId: string;
  title: string;
}

export interface ListConversationsOptions {
  status?: ConversationStatus;
  limit?: number;
  offset?: number;
}

interface ConversationRow {
  id: string;
  tenant_id: string;
  user_id: string;
  title: string;
  status: ConversationStatus;
  created_at: Date;
  updated_at: Date;
}

const CONVERSATION_COLUMNS =
  "id, tenant_id, user_id, title, status, created_at, updated_at";

function mapConversationRow(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    userId: row.user_id,
    title: row.title,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ConversationRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(
    input: CreateConversationInput
  ): Promise<ConversationRecord> {
    const result = await this.db.query<ConversationRow>(
      `INSERT INTO app.conversations (tenant_id, user_id, title)
       VALUES ($1, $2, $3)
       RETURNING ${CONVERSATION_COLUMNS}`,
      [input.tenantId, input.userId, input.title]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert conversation record");
    }

    return mapConversationRow(row);
  }

  public async findByIdForUser(
    id: string,
    tenantId: string,
    userId: string
  ): Promise<ConversationRecord | null> {
    const result = await this.db.query<ConversationRow>(
      `SELECT ${CONVERSATION_COLUMNS}
       FROM app.conversations
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
      [id, tenantId, userId]
    );

    const row = result.rows[0];
    return row ? mapConversationRow(row) : null;
  }

  public async listByUser(
    tenantId: string,
    userId: string,
    options: ListConversationsOptions = {}
  ): Promise<ConversationRecord[]> {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;

    if (options.status) {
      const result = await this.db.query<ConversationRow>(
        `SELECT ${CONVERSATION_COLUMNS}
         FROM app.conversations
         WHERE tenant_id = $1 AND user_id = $2 AND status = $3
         ORDER BY updated_at DESC
         LIMIT $4 OFFSET $5`,
        [tenantId, userId, options.status, limit, offset]
      );

      return result.rows.map(mapConversationRow);
    }

    const result = await this.db.query<ConversationRow>(
      `SELECT ${CONVERSATION_COLUMNS}
       FROM app.conversations
       WHERE tenant_id = $1 AND user_id = $2
       ORDER BY updated_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantId, userId, limit, offset]
    );

    return result.rows.map(mapConversationRow);
  }

  public async updateTitle(
    id: string,
    tenantId: string,
    userId: string,
    title: string
  ): Promise<ConversationRecord | null> {
    const result = await this.db.query<ConversationRow>(
      `UPDATE app.conversations
       SET title = $4, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3
       RETURNING ${CONVERSATION_COLUMNS}`,
      [id, tenantId, userId, title]
    );

    const row = result.rows[0];
    return row ? mapConversationRow(row) : null;
  }

  public async archive(
    id: string,
    tenantId: string,
    userId: string
  ): Promise<ConversationRecord | null> {
    const result = await this.db.query<ConversationRow>(
      `UPDATE app.conversations
       SET status = 'archived', updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3
       RETURNING ${CONVERSATION_COLUMNS}`,
      [id, tenantId, userId]
    );

    const row = result.rows[0];
    return row ? mapConversationRow(row) : null;
  }
}
