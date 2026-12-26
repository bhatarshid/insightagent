import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type { z } from "zod";
import {
  businessRulesFileSchema,
  metricsFileSchema,
  type BusinessMetadata,
} from "../validators/business-metadata.validator.js";

const DEFAULT_METADATA_DIR = path.resolve(
  process.cwd(),
  "database",
  "metadata"
);

async function readAndValidateYaml<TSchema extends z.ZodTypeAny>(
  filePath: string,
  schema: TSchema
): Promise<z.infer<TSchema>> {
  let content: string;
  try {
    content = await readFile(filePath, "utf8");
  } catch (error) {
    throw new Error(
      `Failed to read business metadata file ${filePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  let parsedYaml: unknown;
  try {
    parsedYaml = parseYaml(content);
  } catch (error) {
    throw new Error(
      `Invalid YAML syntax in ${filePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const result = schema.safeParse(parsedYaml);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid business metadata in ${filePath}: ${issues}`);
  }

  return result.data;
}

export async function loadBusinessMetadata(
  metadataDir: string = DEFAULT_METADATA_DIR
): Promise<BusinessMetadata> {
  const rulesPath = path.join(
    metadataDir,
    "business-rules",
    "ecommerce-rules.yaml"
  );
  const metricsPath = path.join(
    metadataDir,
    "metrics",
    "ecommerce-metrics.yaml"
  );

  const [rulesFile, metricsFile] = await Promise.all([
    readAndValidateYaml(rulesPath, businessRulesFileSchema),
    readAndValidateYaml(metricsPath, metricsFileSchema),
  ]);

  return {
    schema: "ecommerce",
    rules: rulesFile.rules,
    tableGuidance: rulesFile.tableGuidance,
    metrics: metricsFile.metrics,
  };
}
