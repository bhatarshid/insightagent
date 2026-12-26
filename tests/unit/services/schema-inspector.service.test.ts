import { describe, expect, it, vi } from "vitest";
import type { QueryExecutor } from "../../../src/infrastructure/database/database.types.js";
import {
  APPROVED_ANALYTICS_SCHEMA,
  APPROVED_ANALYTICS_TABLES,
  SchemaInspectorService,
} from "../../../src/services/schema-inspector.service.js";

function createMockDb(queryImpl: ReturnType<typeof vi.fn>): QueryExecutor {
  return { query: queryImpl } as unknown as QueryExecutor;
}

describe("SchemaInspectorService", () => {
  it("lists only approved tables from the ecommerce schema", async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        { table_name: "customers", table_comment: "Customer accounts" },
        { table_name: "orders", table_comment: "Customer orders" },
      ],
      rowCount: 2,
    });

    const service = new SchemaInspectorService(createMockDb(query));
    const tables = await service.listTables();

    expect(query).toHaveBeenCalledWith(expect.any(String), [
      APPROVED_ANALYTICS_SCHEMA,
      [...APPROVED_ANALYTICS_TABLES],
    ]);
    expect(tables).toEqual([
      {
        schema: "ecommerce",
        name: "customers",
        description: "Customer accounts",
      },
      {
        schema: "ecommerce",
        name: "orders",
        description: "Customer orders",
      },
    ]);
  });

  it("assembles table, column, primary key, and foreign key metadata", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ table_name: "orders", table_comment: "Customer orders" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [
          {
            table_name: "orders",
            column_name: "id",
            data_type: "uuid",
            is_nullable: "NO",
            column_comment: null,
          },
          {
            table_name: "orders",
            column_name: "customer_id",
            data_type: "uuid",
            is_nullable: "NO",
            column_comment: "Owner customer",
          },
        ],
        rowCount: 2,
      })
      .mockResolvedValueOnce({
        rows: [{ table_name: "orders", column_name: "id" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [
          {
            table_name: "orders",
            column_name: "customer_id",
            foreign_table_schema: "ecommerce",
            foreign_table_name: "customers",
            foreign_column_name: "id",
          },
        ],
        rowCount: 1,
      });

    const service = new SchemaInspectorService(createMockDb(query));
    const metadata = await service.getTablesMetadata(["orders"]);

    expect(metadata).toEqual([
      {
        schema: "ecommerce",
        name: "orders",
        description: "Customer orders",
        columns: [
          {
            name: "id",
            dataType: "uuid",
            isNullable: false,
            isPrimaryKey: true,
            description: null,
          },
          {
            name: "customer_id",
            dataType: "uuid",
            isNullable: false,
            isPrimaryKey: false,
            description: "Owner customer",
          },
        ],
        foreignKeys: [
          {
            column: "customer_id",
            referencesSchema: "ecommerce",
            referencesTable: "customers",
            referencesColumn: "id",
          },
        ],
      },
    ]);
  });

  it("filters out unauthorized table names and avoids querying when none are allowed", async () => {
    const query = vi.fn();
    const service = new SchemaInspectorService(createMockDb(query));

    const result = await service.getTablesMetadata([
      "app.users",
      "pg_shadow",
      "tenants",
    ]);

    expect(result).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
});
