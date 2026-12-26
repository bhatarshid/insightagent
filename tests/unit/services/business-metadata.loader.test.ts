import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadBusinessMetadata } from "../../../src/services/business-metadata.loader.js";

describe("loadBusinessMetadata", () => {
  it("loads and validates the repository ecommerce business metadata YAML files", async () => {
    const metadata = await loadBusinessMetadata();

    expect(metadata.schema).toBe("ecommerce");
    expect(metadata.rules.length).toBeGreaterThan(0);
    expect(Object.keys(metadata.tableGuidance)).toEqual(
      expect.arrayContaining([
        "customers",
        "categories",
        "products",
        "orders",
        "order_items",
        "payments",
      ])
    );

    const netRevenue = metadata.metrics.find((m) => m.id === "net_revenue");
    const activeCustomer = metadata.metrics.find(
      (m) => m.id === "active_customer"
    );

    expect(netRevenue?.definition).toContain(
      "Sum of orders.total_amount for delivered orders minus refunds"
    );
    expect(activeCustomer?.definition).toBe(
      "A customer with at least one delivered order."
    );
  });

  it("throws a clear error when YAML syntax is invalid", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "insight-meta-"));
    try {
      await mkdir(path.join(tempDir, "business-rules"), { recursive: true });
      await mkdir(path.join(tempDir, "metrics"), { recursive: true });
      await writeFile(
        path.join(tempDir, "business-rules", "ecommerce-rules.yaml"),
        "version: [invalid yaml"
      );
      await writeFile(
        path.join(tempDir, "metrics", "ecommerce-metrics.yaml"),
        `version: 1\nschema: ecommerce\nmetrics:\n  - id: revenue\n    name: Revenue\n    definition: Delivered orders minus refunds.\n    tables:\n      - ecommerce.orders\n    guidance: Filter delivered.\n`
      );

      await expect(loadBusinessMetadata(tempDir)).rejects.toThrow(
        /Invalid YAML syntax/
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("throws a clear error when metadata fails Zod schema validation", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "insight-meta-"));
    try {
      await mkdir(path.join(tempDir, "business-rules"), { recursive: true });
      await mkdir(path.join(tempDir, "metrics"), { recursive: true });
      await writeFile(
        path.join(tempDir, "business-rules", "ecommerce-rules.yaml"),
        "version: 1\nschema: app\nrules: []\ntableGuidance: {}\n"
      );
      await writeFile(
        path.join(tempDir, "metrics", "ecommerce-metrics.yaml"),
        "version: 1\nschema: ecommerce\nmetrics: []\n"
      );

      await expect(loadBusinessMetadata(tempDir)).rejects.toThrow(
        /Invalid business metadata/
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
