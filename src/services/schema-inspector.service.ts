import type { QueryExecutor } from "../infrastructure/database/database.types.js";

export const APPROVED_ANALYTICS_SCHEMA = "ecommerce" as const;

export const APPROVED_ANALYTICS_TABLES = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "payments",
] as const;

export type ApprovedAnalyticsTable =
  (typeof APPROVED_ANALYTICS_TABLES)[number];

export interface TableSummary {
  schema: string;
  name: string;
  description: string | null;
}

export interface ColumnMetadata {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  description: string | null;
}

export interface ForeignKeyMetadata {
  column: string;
  referencesSchema: string;
  referencesTable: string;
  referencesColumn: string;
}

export interface TableMetadata {
  schema: string;
  name: string;
  description: string | null;
  columns: ColumnMetadata[];
  foreignKeys: ForeignKeyMetadata[];
}

interface TableRow {
  table_name: string;
  table_comment: string | null;
}

interface ColumnRow {
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_comment: string | null;
}

interface PrimaryKeyRow {
  table_name: string;
  column_name: string;
}

interface ForeignKeyRow {
  table_name: string;
  column_name: string;
  foreign_table_schema: string;
  foreign_table_name: string;
  foreign_column_name: string;
}

const APPROVED_TABLE_SET = new Set<string>(APPROVED_ANALYTICS_TABLES);

export class SchemaInspectorService {
  constructor(private readonly db: QueryExecutor) {}

  private resolveAllowedTables(requestedTables?: readonly string[]): string[] {
    if (!requestedTables || requestedTables.length === 0) {
      return [...APPROVED_ANALYTICS_TABLES];
    }

    const allowed = new Set<string>();
    for (const rawName of requestedTables) {
      const normalized = rawName.trim().toLowerCase();
      if (APPROVED_TABLE_SET.has(normalized)) {
        allowed.add(normalized);
      }
    }

    return [...allowed];
  }

  public async listTables(): Promise<TableSummary[]> {
    const result = await this.db.query<TableRow>(
      `SELECT
         c.relname AS table_name,
         obj_description(c.oid, 'pg_class') AS table_comment
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1
         AND c.relkind = 'r'
         AND c.relname = ANY($2::text[])
       ORDER BY c.relname ASC`,
      [APPROVED_ANALYTICS_SCHEMA, [...APPROVED_ANALYTICS_TABLES]]
    );

    return result.rows.map((row) => ({
      schema: APPROVED_ANALYTICS_SCHEMA,
      name: row.table_name,
      description: row.table_comment,
    }));
  }

  public async getTablesMetadata(
    requestedTables?: readonly string[]
  ): Promise<TableMetadata[]> {
    const targetTables = this.resolveAllowedTables(requestedTables);
    if (targetTables.length === 0) {
      return [];
    }

    const [tablesResult, columnsResult, pkResult, fkResult] =
      await Promise.all([
        this.db.query<TableRow>(
          `SELECT
             c.relname AS table_name,
             obj_description(c.oid, 'pg_class') AS table_comment
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = $1
             AND c.relkind = 'r'
             AND c.relname = ANY($2::text[])
           ORDER BY c.relname ASC`,
          [APPROVED_ANALYTICS_SCHEMA, targetTables]
        ),
        this.db.query<ColumnRow>(
          `SELECT
             cols.table_name,
             cols.column_name,
             cols.data_type,
             cols.is_nullable,
             col_description(c.oid, a.attnum) AS column_comment
           FROM information_schema.columns cols
           JOIN pg_namespace n
             ON n.nspname = cols.table_schema
           JOIN pg_class c
             ON c.relnamespace = n.oid
            AND c.relname = cols.table_name
           JOIN pg_attribute a
             ON a.attrelid = c.oid
            AND a.attname = cols.column_name
           WHERE cols.table_schema = $1
             AND cols.table_name = ANY($2::text[])
           ORDER BY cols.table_name ASC, cols.ordinal_position ASC`,
          [APPROVED_ANALYTICS_SCHEMA, targetTables]
        ),
        this.db.query<PrimaryKeyRow>(
          `SELECT
             kcu.table_name,
             kcu.column_name
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
           WHERE tc.constraint_type = 'PRIMARY KEY'
             AND tc.table_schema = $1
             AND kcu.table_name = ANY($2::text[])`,
          [APPROVED_ANALYTICS_SCHEMA, targetTables]
        ),
        this.db.query<ForeignKeyRow>(
          `SELECT
             kcu.table_name,
             kcu.column_name,
             ccu.table_schema AS foreign_table_schema,
             ccu.table_name AS foreign_table_name,
             ccu.column_name AS foreign_column_name
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
           JOIN information_schema.constraint_column_usage ccu
             ON ccu.constraint_name = tc.constraint_name
            AND ccu.table_schema = tc.table_schema
           WHERE tc.constraint_type = 'FOREIGN KEY'
             AND tc.table_schema = $1
             AND kcu.table_name = ANY($2::text[])
             AND ccu.table_schema = $1
           ORDER BY kcu.table_name ASC, kcu.column_name ASC`,
          [APPROVED_ANALYTICS_SCHEMA, targetTables]
        ),
      ]);

    const pkSet = new Set(
      pkResult.rows.map((row) => `${row.table_name}.${row.column_name}`)
    );

    const columnsByTable = new Map<string, ColumnMetadata[]>();
    for (const row of columnsResult.rows) {
      const list = columnsByTable.get(row.table_name) ?? [];
      list.push({
        name: row.column_name,
        dataType: row.data_type,
        isNullable: row.is_nullable === "YES",
        isPrimaryKey: pkSet.has(`${row.table_name}.${row.column_name}`),
        description: row.column_comment,
      });
      columnsByTable.set(row.table_name, list);
    }

    const fksByTable = new Map<string, ForeignKeyMetadata[]>();
    for (const row of fkResult.rows) {
      const list = fksByTable.get(row.table_name) ?? [];
      list.push({
        column: row.column_name,
        referencesSchema: row.foreign_table_schema,
        referencesTable: row.foreign_table_name,
        referencesColumn: row.foreign_column_name,
      });
      fksByTable.set(row.table_name, list);
    }

    return tablesResult.rows.map((row) => ({
      schema: APPROVED_ANALYTICS_SCHEMA,
      name: row.table_name,
      description: row.table_comment,
      columns: columnsByTable.get(row.table_name) ?? [],
      foreignKeys: fksByTable.get(row.table_name) ?? [],
    }));
  }
}
