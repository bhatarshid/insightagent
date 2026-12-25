import type { QueryResultRow } from "pg";

export type QueryParam = unknown;

export interface DatabaseQueryResult<
  TRow extends QueryResultRow = QueryResultRow,
> {
  rows: TRow[];
  rowCount: number;
}

export interface DatabasePoolConfig {
  connectionString: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  statementTimeoutMillis?: number;
}

export interface QueryExecutor {
  query<TRow extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly QueryParam[]
  ): Promise<DatabaseQueryResult<TRow>>;
}
