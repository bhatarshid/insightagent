import type { QueryResultRow } from "pg";
import { z } from "zod";
import type { QueryExecutor } from "../../infrastructure/database/database.types.js";
import type { SqlValidatorService } from "../../services/sql-validator.service.js";

export const EXECUTE_READONLY_QUERY_TOOL_NAME =
  "execute_readonly_query" as const;

export const executeReadonlyQueryArgsSchema = z
  .object({
    sql: z.string().trim().min(1, "sql must not be empty"),
  })
  .strict();

export type ExecuteReadonlyQueryArgs = z.infer<
  typeof executeReadonlyQueryArgsSchema
>;

export type TruncationReason = "row_limit" | "payload_limit";

export interface ExecuteReadonlyQueryOutput {
  columns: string[];
  rows: QueryResultRow[];
  rowCount: number;
  truncated: boolean;
  truncationReason?: TruncationReason;
  referencedTables: string[];
}

export type ExecuteReadonlyQueryResult =
  | {
      status: "success";
      toolName: typeof EXECUTE_READONLY_QUERY_TOOL_NAME;
      data: ExecuteReadonlyQueryOutput;
      durationMs: number;
    }
  | {
      status: "error";
      toolName: typeof EXECUTE_READONLY_QUERY_TOOL_NAME;
      errorCode: string;
      errorMessage: string;
      retryable: boolean;
      durationMs: number;
    };

export interface ExecuteReadonlyQueryToolDependencies {
  analyticsDb: QueryExecutor;
  sqlValidator: Pick<SqlValidatorService, "validate">;
  maxRows?: number;
  maxPayloadBytes?: number;
}

const DEFAULT_MAX_ROWS = 100;
const DEFAULT_MAX_PAYLOAD_BYTES = 65_536;

interface NormalizedRows {
  rows: QueryResultRow[];
  truncated: boolean;
  truncationReason?: TruncationReason;
}

function applyResultLimits(
  rawRows: QueryResultRow[],
  maxRows: number,
  maxPayloadBytes: number
): NormalizedRows {
  let truncated = false;
  let truncationReason: TruncationReason | undefined;

  let candidateRows = rawRows;
  if (candidateRows.length > maxRows) {
    candidateRows = candidateRows.slice(0, maxRows);
    truncated = true;
    truncationReason = "row_limit";
  }

  const keptRows: QueryResultRow[] = [];
  for (const row of candidateRows) {
    const nextRows = [...keptRows, row];
    const byteSize = Buffer.byteLength(JSON.stringify(nextRows), "utf8");
    if (byteSize > maxPayloadBytes) {
      truncated = true;
      truncationReason = "payload_limit";
      break;
    }
    keptRows.push(row);
  }

  return {
    rows: keptRows,
    truncated,
    ...(truncationReason ? { truncationReason } : {}),
  };
}

function mapDatabaseError(error: unknown): {
  errorCode: string;
  errorMessage: string;
  retryable: boolean;
} {
  const record =
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)
      : {};
  const pgCode = typeof record.code === "string" ? record.code : undefined;
  const message = error instanceof Error ? error.message.toLowerCase() : "";

  if (pgCode === "57014" || message.includes("statement timeout")) {
    return {
      errorCode: "QUERY_TIMEOUT",
      errorMessage:
        "Query exceeded the allowed execution time limit. Try narrowing filters or aggregating further.",
      retryable: true,
    };
  }

  if (pgCode === "42501") {
    return {
      errorCode: "PERMISSION_DENIED",
      errorMessage: "Query was rejected due to database permission boundaries.",
      retryable: false,
    };
  }

  if (
    pgCode === "42703" ||
    pgCode === "42P01" ||
    pgCode === "42601" ||
    pgCode === "22P02"
  ) {
    return {
      errorCode: "QUERY_EXECUTION_ERROR",
      errorMessage:
        "Query failed due to an invalid column, table, type, or SQL syntax. Verify schema names and retry.",
      retryable: true,
    };
  }

  return {
    errorCode: "DATABASE_ERROR",
    errorMessage: "Database query execution failed.",
    retryable: false,
  };
}

export function createExecuteReadonlyQueryTool(
  deps: ExecuteReadonlyQueryToolDependencies
) {
  const maxRows = deps.maxRows ?? DEFAULT_MAX_ROWS;
  const maxPayloadBytes = deps.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES;

  return {
    name: EXECUTE_READONLY_QUERY_TOOL_NAME,

    async execute(rawArgs: unknown): Promise<ExecuteReadonlyQueryResult> {
      const startedAt = Date.now();
      const parsed = executeReadonlyQueryArgsSchema.safeParse(rawArgs);

      if (!parsed.success) {
        const issues = parsed.error.issues
          .map(
            (issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`
          )
          .join("; ");

        return {
          status: "error",
          toolName: EXECUTE_READONLY_QUERY_TOOL_NAME,
          errorCode: "INVALID_TOOL_ARGUMENTS",
          errorMessage: `Invalid arguments for execute_readonly_query: ${issues}`,
          retryable: true,
          durationMs: Date.now() - startedAt,
        };
      }

      const validation = deps.sqlValidator.validate(parsed.data.sql);
      if (!validation.valid) {
        return {
          status: "error",
          toolName: EXECUTE_READONLY_QUERY_TOOL_NAME,
          errorCode: validation.code,
          errorMessage: validation.message,
          retryable: true,
          durationMs: Date.now() - startedAt,
        };
      }

      const boundedSql = `SELECT * FROM (${validation.sql}) AS insight_query LIMIT $1`;

      try {
        const result = await deps.analyticsDb.query(boundedSql, [maxRows + 1]);
        const normalized = applyResultLimits(
          result.rows,
          maxRows,
          maxPayloadBytes
        );
        const firstRow = normalized.rows[0] ?? result.rows[0];
        const columns = firstRow ? Object.keys(firstRow) : [];

        return {
          status: "success",
          toolName: EXECUTE_READONLY_QUERY_TOOL_NAME,
          data: {
            columns,
            rows: normalized.rows,
            rowCount: normalized.rows.length,
            truncated: normalized.truncated,
            ...(normalized.truncationReason
              ? { truncationReason: normalized.truncationReason }
              : {}),
            referencedTables: validation.referencedTables,
          },
          durationMs: Date.now() - startedAt,
        };
      } catch (error) {
        const mapped = mapDatabaseError(error);
        return {
          status: "error",
          toolName: EXECUTE_READONLY_QUERY_TOOL_NAME,
          ...mapped,
          durationMs: Date.now() - startedAt,
        };
      }
    },
  };
}
