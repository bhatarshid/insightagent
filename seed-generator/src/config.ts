import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { DatabaseConfig, GeneratorConfig } from "./types.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, "../../.env");
dotenv.config({ path: rootEnvPath });

const DEFAULT_SEED = 20250101;
const DEFAULT_CURRENCY = "USD";
const DEFAULT_TAX_RATE_BPS = 800; // 8.00%
const DEFAULT_TARGET_SCHEMA = "ecommerce";
const DEFAULT_BATCH_SIZE = 100;

const IDENTIFIER_PATTERN = /^[a-z_][a-z0-9_]*$/;

function parseArgValue(args: string[], flag: string): string | undefined {
  const prefix = `${flag}=`;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === undefined) {
      continue;
    }
    if (arg === flag && i + 1 < args.length) {
      return args[i + 1];
    }
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
  }
  return undefined;
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === "") {
    return defaultValue;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  throw new Error(`Invalid boolean value: "${value}". Expected true or false.`);
}

function parseInteger(
  raw: string | undefined,
  name: string,
  defaultValue: number,
  min?: number,
  max?: number,
): number {
  if (raw === undefined || raw.trim() === "") {
    return defaultValue;
  }
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new Error(`Invalid integer for ${name}: "${raw}".`);
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Integer out of safe range for ${name}: "${raw}".`);
  }
  if (min !== undefined && parsed < min) {
    throw new Error(`${name} must be >= ${min}, received ${parsed}.`);
  }
  if (max !== undefined && parsed > max) {
    throw new Error(`${name} must be <= ${max}, received ${parsed}.`);
  }
  return parsed;
}

export function loadGeneratorConfig(argv: string[] = process.argv.slice(2)): GeneratorConfig {
  const seedRaw = parseArgValue(argv, "--seed") ?? process.env["SEED"];
  const currencyRaw = parseArgValue(argv, "--currency") ?? process.env["CURRENCY"];
  const taxRateRaw = parseArgValue(argv, "--tax-rate-bps") ?? process.env["TAX_RATE_BPS"];
  const schemaRaw = parseArgValue(argv, "--schema") ?? process.env["TARGET_SCHEMA"];
  const batchSizeRaw = parseArgValue(argv, "--batch-size") ?? process.env["BATCH_SIZE"];

  const hasResetFlag = argv.includes("--reset");
  const hasDryRunFlag = argv.includes("--dry-run");

  const targetSchema = (schemaRaw ?? DEFAULT_TARGET_SCHEMA).trim();
  if (!IDENTIFIER_PATTERN.test(targetSchema)) {
    throw new Error(
      `Invalid TARGET_SCHEMA "${targetSchema}". Must match /^[a-z_][a-z0-9_]*$/.`,
    );
  }
  if (targetSchema === "app" || targetSchema === "public" || targetSchema === "pg_catalog") {
    throw new Error(
      `Refusing to target reserved or application schema "${targetSchema}". Use "ecommerce".`,
    );
  }

  const currency = (currencyRaw ?? DEFAULT_CURRENCY).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error(`Invalid CURRENCY "${currency}". Expected a 3-letter ISO code such as USD.`);
  }

  return {
    seed: parseInteger(seedRaw, "SEED", DEFAULT_SEED, 0, 2147483647),
    currency,
    taxRateBps: parseInteger(taxRateRaw, "TAX_RATE_BPS", DEFAULT_TAX_RATE_BPS, 0, 5000),
    targetSchema,
    batchSize: parseInteger(batchSizeRaw, "BATCH_SIZE", DEFAULT_BATCH_SIZE, 1, 1000),
    resetData: hasResetFlag || parseBoolean(process.env["RESET_DATA"], false),
    dryRun: hasDryRunFlag,
  };
}

export function loadDatabaseConfig(): DatabaseConfig {
  const connectionString = process.env["DATABASE_URL"]?.trim();
  const ssl = parseBoolean(process.env["PGSSL"], false);

  if (connectionString) {
    return {
      connectionString,
      ssl,
    };
  }

  const portRaw = process.env["PGPORT"];
  const port = parseInteger(portRaw, "PGPORT", 5432, 1, 65535);

  return {
    host: process.env["PGHOST"]?.trim() || "localhost",
    port,
    database: process.env["PGDATABASE"]?.trim() || "insightagent",
    user: process.env["PGUSER"]?.trim() || "postgres",
    password: process.env["PGPASSWORD"],
    ssl,
  };
}
