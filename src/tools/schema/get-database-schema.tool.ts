import { z } from "zod";
import {
  APPROVED_ANALYTICS_SCHEMA,
  APPROVED_ANALYTICS_TABLES,
  type SchemaInspectorService,
  type TableMetadata,
  type TableSummary,
} from "../../services/schema-inspector.service.js";
import type {
  BusinessMetadata,
  BusinessRule,
  MetricDefinition,
  TableGuidance,
} from "../../validators/business-metadata.validator.js";

export const GET_DATABASE_SCHEMA_TOOL_NAME = "get_database_schema" as const;

export const getDatabaseSchemaArgsSchema = z
  .object({
    tables: z.array(z.string().trim().min(1)).max(20).optional(),
    includeBusinessRules: z.boolean().default(true),
    includeMetrics: z.boolean().default(true),
  })
  .strict();

export type GetDatabaseSchemaArgs = z.infer<
  typeof getDatabaseSchemaArgsSchema
>;

export interface SchemaTableOverview extends TableSummary {
  guidance?: TableGuidance;
}

export interface SchemaTableDetail extends TableMetadata {
  guidance?: TableGuidance;
}

export interface GetDatabaseSchemaOutput {
  schema: typeof APPROVED_ANALYTICS_SCHEMA;
  mode: "overview" | "detail";
  tables: SchemaTableOverview[] | SchemaTableDetail[];
  businessRules?: BusinessRule[];
  metrics?: MetricDefinition[];
}

export type GetDatabaseSchemaResult =
  | {
      status: "success";
      toolName: typeof GET_DATABASE_SCHEMA_TOOL_NAME;
      data: GetDatabaseSchemaOutput;
      durationMs: number;
    }
  | {
      status: "error";
      toolName: typeof GET_DATABASE_SCHEMA_TOOL_NAME;
      errorCode: string;
      errorMessage: string;
      retryable: boolean;
      durationMs: number;
    };

export interface GetDatabaseSchemaToolDependencies {
  schemaInspector: Pick<
    SchemaInspectorService,
    "listTables" | "getTablesMetadata"
  >;
  businessMetadata: BusinessMetadata;
}

const APPROVED_TABLE_SET = new Set<string>(APPROVED_ANALYTICS_TABLES);

function selectRelevantMetrics(
  metrics: MetricDefinition[],
  requestedTables?: readonly string[]
): MetricDefinition[] {
  if (!requestedTables || requestedTables.length === 0) {
    return metrics;
  }

  const normalizedSet = new Set(
    requestedTables.map((table) => `${APPROVED_ANALYTICS_SCHEMA}.${table}`)
  );

  const relevant = metrics.filter((metric) =>
    metric.tables.some((table) => normalizedSet.has(table.toLowerCase()))
  );

  return relevant.length > 0 ? relevant : [];
}

export function createGetDatabaseSchemaTool(
  deps: GetDatabaseSchemaToolDependencies
) {
  return {
    name: GET_DATABASE_SCHEMA_TOOL_NAME,

    async execute(rawArgs: unknown): Promise<GetDatabaseSchemaResult> {
      const startedAt = Date.now();
      const parsed = getDatabaseSchemaArgsSchema.safeParse(rawArgs ?? {});

      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`)
          .join("; ");

        return {
          status: "error",
          toolName: GET_DATABASE_SCHEMA_TOOL_NAME,
          errorCode: "INVALID_TOOL_ARGUMENTS",
          errorMessage: `Invalid arguments for get_database_schema: ${issues}`,
          retryable: true,
          durationMs: Date.now() - startedAt,
        };
      }

      const { tables, includeBusinessRules, includeMetrics } = parsed.data;

      try {
        if (!tables || tables.length === 0) {
          const summaries = await deps.schemaInspector.listTables();
          const enriched: SchemaTableOverview[] = summaries.map((table) => {
            const guidance = deps.businessMetadata.tableGuidance[table.name];
            return {
              ...table,
              ...(guidance ? { guidance } : {}),
            };
          });

          const output: GetDatabaseSchemaOutput = {
            schema: APPROVED_ANALYTICS_SCHEMA,
            mode: "overview",
            tables: enriched,
            ...(includeBusinessRules
              ? { businessRules: deps.businessMetadata.rules }
              : {}),
            ...(includeMetrics
              ? { metrics: deps.businessMetadata.metrics }
              : {}),
          };

          return {
            status: "success",
            toolName: GET_DATABASE_SCHEMA_TOOL_NAME,
            data: output,
            durationMs: Date.now() - startedAt,
          };
        }

        const normalizedTables = tables.map((table) => table.toLowerCase());
        const disallowed = normalizedTables.filter(
          (table) => !APPROVED_TABLE_SET.has(table)
        );

        if (disallowed.length > 0) {
          return {
            status: "error",
            toolName: GET_DATABASE_SCHEMA_TOOL_NAME,
            errorCode: "TABLE_NOT_ALLOWED",
            errorMessage: `Requested table(s) are not permitted: ${disallowed.join(", ")}. Allowed tables: ${APPROVED_ANALYTICS_TABLES.join(", ")}.`,
            retryable: true,
            durationMs: Date.now() - startedAt,
          };
        }

        const details =
          await deps.schemaInspector.getTablesMetadata(normalizedTables);
        const enriched: SchemaTableDetail[] = details.map((table) => {
          const guidance = deps.businessMetadata.tableGuidance[table.name];
          return {
            ...table,
            ...(guidance ? { guidance } : {}),
          };
        });

        const output: GetDatabaseSchemaOutput = {
          schema: APPROVED_ANALYTICS_SCHEMA,
          mode: "detail",
          tables: enriched,
          ...(includeBusinessRules
            ? { businessRules: deps.businessMetadata.rules }
            : {}),
          ...(includeMetrics
            ? {
                metrics: selectRelevantMetrics(
                  deps.businessMetadata.metrics,
                  normalizedTables
                ),
              }
            : {}),
        };

        return {
          status: "success",
          toolName: GET_DATABASE_SCHEMA_TOOL_NAME,
          data: output,
          durationMs: Date.now() - startedAt,
        };
      } catch {
        return {
          status: "error",
          toolName: GET_DATABASE_SCHEMA_TOOL_NAME,
          errorCode: "SCHEMA_INSPECTION_FAILED",
          errorMessage: "Failed to retrieve database schema metadata.",
          retryable: true,
          durationMs: Date.now() - startedAt,
        };
      }
    },
  };
}

export function formatSchemaContextForPrompt(
  output: GetDatabaseSchemaOutput
): string {
  const lines: string[] = [`Schema: ${output.schema} (${output.mode})`];

  for (const table of output.tables) {
    lines.push(`\nTable ${table.schema}.${table.name}:`);
    if (table.description) {
      lines.push(`  Description: ${table.description}`);
    }
    if (table.guidance) {
      lines.push(`  Meaning: ${table.guidance.meaning}`);
      lines.push(`  Join guidance: ${table.guidance.joinGuidance}`);
    }

    if ("columns" in table) {
      lines.push("  Columns:");
      for (const col of table.columns) {
        const flags: string[] = [];
        if (col.isPrimaryKey) flags.push("PK");
        flags.push(col.isNullable ? "NULL" : "NOT NULL");
        const desc = col.description ? ` — ${col.description}` : "";
        lines.push(`    - ${col.name}: ${col.dataType} (${flags.join(", ")})${desc}`);
      }

      if (table.foreignKeys.length > 0) {
        lines.push("  Foreign keys:");
        for (const fk of table.foreignKeys) {
          lines.push(
            `    - ${fk.column} -> ${fk.referencesSchema}.${fk.referencesTable}.${fk.referencesColumn}`
          );
        }
      }
    }
  }

  if (output.businessRules && output.businessRules.length > 0) {
    lines.push("\nBusiness rules:");
    for (const rule of output.businessRules) {
      lines.push(`  - [${rule.id}] ${rule.description}`);
    }
  }

  if (output.metrics && output.metrics.length > 0) {
    lines.push("\nMetrics:");
    for (const metric of output.metrics) {
      lines.push(`  - ${metric.name} (${metric.id}): ${metric.definition}`);
      lines.push(`    Guidance: ${metric.guidance}`);
    }
  }

  return lines.join("\n");
}
