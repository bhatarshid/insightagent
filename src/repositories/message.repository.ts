import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export type MessageRole = "user" | "assistant";

export interface MessageRecord {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface CreateMessageInput {
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata?: Record<string, unknown>;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

const MESSAGE_COLUMNS =
  "id, conversation_id, role, content, metadata, created_at";

function mapMessageRow(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    metadata: row.metadata,
    createdAt: row.created_at,
  };
}

export class MessageRepository {
  constructor(private readonly db: QueryExecutor) {}

  public async create(input: CreateMessageInput): Promise<MessageRecord> {
    const result = await this.db.query<MessageRow>(
      `INSERT INTO app.messages (conversation_id, role, content, metadata)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING ${MESSAGE_COLUMNS}`,
      [
        input.conversationId,
        input.role,
        input.content,
        JSON.stringify(input.metadata ?? {}),
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("Failed to insert message record");
    }

    return mapMessageRow(row);
  }

  public async findById(id: string): Promise<MessageRecord | null> {
    const result = await this.db.query<MessageRow>(
      `SELECT ${MESSAGE_COLUMNS}
       FROM app.messages
       WHERE id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapMessageRow(row) : null;
  }

  public async listByConversation(
    conversationId: string,
    limit = 100,
    offset = 0
  ): Promise<MessageRecord[]> {
    const result = await this.db.query<MessageRow>(
      `SELECT ${MESSAGE_COLUMNS}
       FROM app.messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC
       LIMIT $2 OFFSET $3`,
      [conversationId, limit, offset]
    );

    return result.rows.map(mapMessageRow);
  }
}
