import { parse, type Statement } from "pgsql-ast-parser";
import {
  APPROVED_ANALYTICS_SCHEMA,
  APPROVED_ANALYTICS_TABLES,
} from "./schema-inspector.service.js";

export const APPROVED_SQL_FUNCTIONS = new Set<string>([
  "abs",
  "avg",
  "bool_and",
  "bool_or",
  "ceil",
  "ceiling",
  "coalesce",
  "concat",
  "concat_ws",
  "count",
  "current_date",
  "current_timestamp",
  "date_part",
  "date_trunc",
  "dense_rank",
  "extract",
  "floor",
  "greatest",
  "lag",
  "lead",
  "least",
  "length",
  "lower",
  "max",
  "min",
  "now",
  "nullif",
  "rank",
  "round",
  "row_number",
  "substring",
  "sum",
  "to_char",
  "trim",
  "upper",
]);

export type SqlValidationErrorCode =
  | "EMPTY_QUERY"
  | "QUERY_TOO_LONG"
  | "SQL_PARSE_ERROR"
  | "MULTIPLE_STATEMENTS"
  | "DISALLOWED_STATEMENT"
  | "UNAUTHORIZED_SCHEMA"
  | "UNAUTHORIZED_TABLE"
  | "DISALLOWED_FUNCTION"
  | "QUERY_TOO_COMPLEX";

export type SqlValidationResult =
  | {
      valid: true;
      sql: string;
      referencedTables: string[];
    }
  | {
      valid: false;
      code: SqlValidationErrorCode;
      message: string;
    };

export interface SqlValidatorOptions {
  maxQueryLength?: number;
  maxJoins?: number;
  allowedTables?: readonly string[];
  allowedFunctions?: ReadonlySet<string>;
}

const DEFAULT_MAX_QUERY_LENGTH = 10_000;
const DEFAULT_MAX_JOINS = 10;

class ValidationFailure extends Error {
  constructor(
    public readonly code: SqlValidationErrorCode,
    message: string
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripTrailingSemicolon(sql: string): string {
  return sql.trim().replace(/;+\s*$/, "").trim();
}

export class SqlValidatorService {
  private readonly maxQueryLength: number;
  private readonly maxJoins: number;
  private readonly allowedTables: Set<string>;
  private readonly allowedFunctions: ReadonlySet<string>;

  constructor(options: SqlValidatorOptions = {}) {
    this.maxQueryLength = options.maxQueryLength ?? DEFAULT_MAX_QUERY_LENGTH;
    this.maxJoins = options.maxJoins ?? DEFAULT_MAX_JOINS;
    this.allowedTables = new Set(
      (options.allowedTables ?? APPROVED_ANALYTICS_TABLES).map((t) =>
        t.toLowerCase()
      )
    );
    this.allowedFunctions = options.allowedFunctions ?? APPROVED_SQL_FUNCTIONS;
  }

  public validate(rawSql: string): SqlValidationResult {
    const trimmed = rawSql.trim();
    if (trimmed.length === 0) {
      return {
        valid: false,
        code: "EMPTY_QUERY",
        message: "SQL query must not be empty.",
      };
    }

    if (trimmed.length > this.maxQueryLength) {
      return {
        valid: false,
        code: "QUERY_TOO_LONG",
        message: `SQL query exceeds maximum allowed length of ${this.maxQueryLength} characters.`,
      };
    }

    let statements: Statement[];
    try {
      statements = parse(trimmed);
    } catch {
      return {
        valid: false,
        code: "SQL_PARSE_ERROR",
        message: "SQL query could not be parsed as valid PostgreSQL syntax.",
      };
    }

    if (statements.length === 0) {
      return {
        valid: false,
        code: "EMPTY_QUERY",
        message: "SQL query must contain a SELECT statement.",
      };
    }

    if (statements.length > 1) {
      return {
        valid: false,
        code: "MULTIPLE_STATEMENTS",
        message: "Only a single SQL statement is permitted.",
      };
    }

    const rootStatement = statements[0]!;
    const cteNames = new Set<string>();
    const referencedTables = new Set<string>();
    const state = { joinCount: 0 };

    try {
      this.assertReadOnlyStatement(rootStatement, cteNames);
      this.walkNode(rootStatement, cteNames, referencedTables, state);
    } catch (error) {
      if (error instanceof ValidationFailure) {
        return {
          valid: false,
          code: error.code,
          message: error.message,
        };
      }
      throw error;
    }

    return {
      valid: true,
      sql: stripTrailingSemicolon(trimmed),
      referencedTables: [...referencedTables].sort(),
    };
  }

  private assertReadOnlyStatement(
    node: Record<string, unknown> | Statement,
    cteNames: Set<string>
  ): void {
    const record = node as unknown as Record<string, unknown>;
    const type = record.type;

    if (type === "select") {
      if (record.for) {
        throw new ValidationFailure(
          "DISALLOWED_STATEMENT",
          "SELECT locking clauses (FOR UPDATE/SHARE) are not permitted."
        );
      }
      if (record.into) {
        throw new ValidationFailure(
          "DISALLOWED_STATEMENT",
          "SELECT INTO statements are not permitted."
        );
      }
      return;
    }

    if (type === "with") {
      const bind = record.bind;
      if (Array.isArray(bind)) {
        for (const cte of bind) {
          if (isRecord(cte)) {
            if (isRecord(cte.alias) && typeof cte.alias.name === "string") {
              cteNames.add(cte.alias.name.toLowerCase());
            }
            if (isRecord(cte.statement)) {
              this.assertReadOnlyStatement(cte.statement, cteNames);
            } else {
              throw new ValidationFailure(
                "DISALLOWED_STATEMENT",
                "CTE must be a read-only SELECT statement."
              );
            }
          }
        }
      }

      if (isRecord(record.in)) {
        this.assertReadOnlyStatement(record.in, cteNames);
        return;
      }

      throw new ValidationFailure(
        "DISALLOWED_STATEMENT",
        "WITH statement must end with a read-only SELECT statement."
      );
    }

    if (type === "union" || type === "union all") {
      if (isRecord(record.left)) {
        this.assertReadOnlyStatement(record.left, cteNames);
      }
      if (isRecord(record.right)) {
        this.assertReadOnlyStatement(record.right, cteNames);
      }
      return;
    }

    throw new ValidationFailure(
      "DISALLOWED_STATEMENT",
      "Only read-only SELECT queries are permitted."
    );
  }

  private walkNode(
    node: unknown,
    cteNames: Set<string>,
    referencedTables: Set<string>,
    state: { joinCount: number }
  ): void {
    if (Array.isArray(node)) {
      for (const item of node) {
        this.walkNode(item, cteNames, referencedTables, state);
      }
      return;
    }

    if (!isRecord(node)) {
      return;
    }

    const type = node.type;

    if (isRecord(node.join)) {
      state.joinCount += 1;
      if (state.joinCount > this.maxJoins) {
        throw new ValidationFailure(
          "QUERY_TOO_COMPLEX",
          `Query exceeds maximum allowed join count (${this.maxJoins}).`
        );
      }
    }

    if (type === "table") {
      this.validateTableReference(node, cteNames, referencedTables);
      if (isRecord(node.join)) {
        this.walkNode(node.join, cteNames, referencedTables, state);
      }
      return;
    }

    if (type === "call") {
      this.validateFunctionCall(node);
    }

    if (type === "select") {
      this.assertReadOnlyStatement(node, cteNames);
    }

    if (type === "with") {
      this.assertReadOnlyStatement(node, cteNames);
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === "_location") {
        continue;
      }
      this.walkNode(value, cteNames, referencedTables, state);
    }
  }

  private validateTableReference(
    node: Record<string, unknown>,
    cteNames: Set<string>,
    referencedTables: Set<string>
  ): void {
    const nameNode = node.name;
    if (!isRecord(nameNode) || typeof nameNode.name !== "string") {
      return;
    }

    const tableName = nameNode.name.toLowerCase();
    const schemaName =
      typeof nameNode.schema === "string"
        ? nameNode.schema.toLowerCase()
        : undefined;

    if (!schemaName && cteNames.has(tableName)) {
      return;
    }

    if (schemaName && schemaName !== APPROVED_ANALYTICS_SCHEMA) {
      throw new ValidationFailure(
        "UNAUTHORIZED_SCHEMA",
        `Access to schema '${schemaName}' is not permitted.`
      );
    }

    if (!this.allowedTables.has(tableName)) {
      throw new ValidationFailure(
        "UNAUTHORIZED_TABLE",
        `Access to table '${tableName}' is not permitted.`
      );
    }

    referencedTables.add(`${APPROVED_ANALYTICS_SCHEMA}.${tableName}`);
  }

  private validateFunctionCall(node: Record<string, unknown>): void {
    const fnNode = node.function;
    if (!isRecord(fnNode) || typeof fnNode.name !== "string") {
      return;
    }

    if (typeof fnNode.schema === "string" && fnNode.schema.length > 0) {
      throw new ValidationFailure(
        "DISALLOWED_FUNCTION",
        `Schema-qualified function '${fnNode.schema}.${fnNode.name}' is not permitted.`
      );
    }

    const fnName = fnNode.name.toLowerCase();
    if (!this.allowedFunctions.has(fnName)) {
      throw new ValidationFailure(
        "DISALLOWED_FUNCTION",
        `Function '${fnName}' is not permitted.`
      );
    }
  }
}
