import { describe, expect, it, vi } from "vitest";
import {
  createGetDatabaseSchemaTool,
  formatSchemaContextForPrompt,
} from "../../../src/tools/schema/get-database-schema.tool.js";
import type { BusinessMetadata } from "../../../src/validators/business-metadata.validator.js";

const sampleMetadata: BusinessMetadata = {
  schema: "ecommerce",
  rules: [
    {
      id: "delivered_orders_threshold",
      description: "Finalized revenue includes delivered orders only.",
    },
  ],
  tableGuidance: {
    orders: {
      meaning: "Customer orders with totals.",
      joinGuidance: "Join payments via orders.id = payments.order_id.",
    },
    customers: {
      meaning: "Customer profiles.",
      joinGuidance: "Join orders via customers.id = orders.customer_id.",
    },
  },
  metrics: [
    {
      id: "net_revenue",
      name: "Net Revenue",
      definition: "Sum of delivered order totals minus refunds.",
      tables: ["ecommerce.orders", "ecommerce.payments"],
      guidance: "Aggregate refunds by order_id before joining.",
    },
    {
      id: "active_customer",
      name: "Active Customer",
      definition: "A customer with at least one delivered order.",
      tables: ["ecommerce.customers", "ecommerce.orders"],
      guidance: "Use COUNT(DISTINCT customer_id).",
    },
  ],
};

describe("get_database_schema tool", () => {
  it("returns a compact overview when no tables are specified", async () => {
    const schemaInspector = {
      listTables: vi.fn().mockResolvedValueOnce([
        { schema: "ecommerce", name: "orders", description: "Orders table" },
        {
          schema: "ecommerce",
          name: "customers",
          description: "Customers table",
        },
      ]),
      getTablesMetadata: vi.fn(),
    };

    const tool = createGetDatabaseSchemaTool({
      schemaInspector,
      businessMetadata: sampleMetadata,
    });

    const result = await tool.execute({});

    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data.mode).toBe("overview");
      expect(result.data.tables).toHaveLength(2);
      expect(result.data.businessRules).toHaveLength(1);
      expect(result.data.metrics).toHaveLength(2);
    }
    expect(schemaInspector.listTables).toHaveBeenCalledTimes(1);
    expect(schemaInspector.getTablesMetadata).not.toHaveBeenCalled();
  });

  it("returns detailed metadata and relevant metrics for requested tables", async () => {
    const schemaInspector = {
      listTables: vi.fn(),
      getTablesMetadata: vi.fn().mockResolvedValueOnce([
        {
          schema: "ecommerce",
          name: "orders",
          description: "Orders table",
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
              description: "Customer ID",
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
      ]),
    };

    const tool = createGetDatabaseSchemaTool({
      schemaInspector,
      businessMetadata: sampleMetadata,
    });

    const result = await tool.execute({
      tables: ["orders"],
      includeBusinessRules: false,
    });

    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.data.mode).toBe("detail");
      expect(result.data.businessRules).toBeUndefined();
      expect(result.data.metrics).toHaveLength(2);

      const formatted = formatSchemaContextForPrompt(result.data);
      expect(formatted).toContain("Table ecommerce.orders:");
      expect(formatted).toContain("id: uuid (PK, NOT NULL)");
      expect(formatted).toContain(
        "customer_id -> ecommerce.customers.id"
      );
      expect(formatted).toContain("Net Revenue (net_revenue)");
    }
  });

  it("rejects unauthorized table names with TABLE_NOT_ALLOWED", async () => {
    const schemaInspector = {
      listTables: vi.fn(),
      getTablesMetadata: vi.fn(),
    };

    const tool = createGetDatabaseSchemaTool({
      schemaInspector,
      businessMetadata: sampleMetadata,
    });

    const result = await tool.execute({ tables: ["app.users"] });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.errorCode).toBe("TABLE_NOT_ALLOWED");
      expect(result.retryable).toBe(true);
    }
    expect(schemaInspector.getTablesMetadata).not.toHaveBeenCalled();
  });

  it("rejects invalid tool arguments with INVALID_TOOL_ARGUMENTS", async () => {
    const tool = createGetDatabaseSchemaTool({
      schemaInspector: { listTables: vi.fn(), getTablesMetadata: vi.fn() },
      businessMetadata: sampleMetadata,
    });

    const result = await tool.execute({
      tables: "orders",
      unexpected: true,
    });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.errorCode).toBe("INVALID_TOOL_ARGUMENTS");
      expect(result.retryable).toBe(true);
    }
  });
});
