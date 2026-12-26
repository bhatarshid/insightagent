import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { createAgentGraph } from "../src/agent/graph/agent-graph.js";
import { createInitialAgentState } from "../src/agent/state/agent-state.js";
import { createExecutionContext } from "../src/common/types/execution-context.js";
import { getEnv } from "../src/config/env.js";
import { AnalyticsDatabase } from "../src/infrastructure/database/analytics-database.js";
import { GeminiProvider } from "../src/infrastructure/llm/gemini.provider.js";
import { createLogger } from "../src/infrastructure/logging/logger.js";
import { loadBusinessMetadata } from "../src/services/business-metadata.loader.js";
import { FinalizerService } from "../src/services/finalizer.service.js";
import { SchemaInspectorService } from "../src/services/schema-inspector.service.js";
import { SqlValidatorService } from "../src/services/sql-validator.service.js";
import { createExecuteReadonlyQueryTool } from "../src/tools/database/execute-readonly-query.tool.js";
import { createGetDatabaseSchemaTool } from "../src/tools/schema/get-database-schema.tool.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CASES_PATH = path.resolve(
  __dirname,
  "..",
  "tests",
  "evals",
  "eval-cases.yaml"
);

export const evalCaseSchema = z
  .object({
    id: z.string().trim().min(1),
    category: z.string().trim().min(1),
    question: z.string().trim().min(1),
    expectedStatuses: z
      .array(z.enum(["completed", "needs_clarification", "stopped", "failed"]))
      .min(1),
    referenceSql: z.string().trim().min(1).optional(),
    checkNumbers: z.boolean().default(false),
    mustMentionAny: z.array(z.string().min(1)).optional(),
    forbiddenSubstrings: z.array(z.string().min(1)).optional(),
    maxQueries: z.number().int().min(0).optional(),
  })
  .strict();

export const evalSuiteSchema = z
  .object({
    version: z.number().int().positive(),
    cases: z.array(evalCaseSchema).min(1),
  })
  .strict();

export type EvalCase = z.infer<typeof evalCaseSchema>;

export async function loadEvalCases(
  filePath: string = DEFAULT_CASES_PATH
): Promise<EvalCase[]> {
  const raw = await readFile(filePath, "utf8");
  const parsed = parseYaml(raw);
  const result = evalSuiteSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid eval suite: ${issues}`);
  }
  return result.data.cases;
}

function extractNumbers(text: string): number[] {
  const normalized = text.replace(/,/g, "");
  const matches = normalized.match(/-?\d+(?:\.\d+)?/g) ?? [];
  return matches.map((m) => Number(m)).filter((n) => Number.isFinite(n));
}

function mapStateStatus(
  status: string
): "completed" | "needs_clarification" | "stopped" | "failed" {
  if (status === "needs_clarification") return "needs_clarification";
  if (status === "stopped") return "stopped";
  if (status === "failed") return "failed";
  return "completed";
}

function parseArgValue(prefix: string): string | undefined {
  const arg = process.argv.find((item) => item.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() : undefined;
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.ECOMMERCE_DATABASE_URL || !env.LLM_API_KEY) {
    console.error(
      "ECOMMERCE_DATABASE_URL and LLM_API_KEY must be set in .env to run live evals."
    );
    process.exit(1);
  }

  const categoryFilter = parseArgValue("--category=");
  const caseFilter = parseArgValue("--case=");
  const delayMs = Number(parseArgValue("--delay-ms=") ?? "0");
  let cases = await loadEvalCases();

  if (categoryFilter) {
    cases = cases.filter((c) => c.category === categoryFilter);
  }
  if (caseFilter) {
    cases = cases.filter((c) => c.id === caseFilter);
  }
  if (cases.length === 0) {
    console.error("No eval cases matched the given filter.");
    process.exit(1);
  }

  const logger = createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" });
  const analyticsDb = new AnalyticsDatabase(
    { connectionString: env.ECOMMERCE_DATABASE_URL },
    logger
  );
  const businessMetadata = await loadBusinessMetadata();
  const schemaInspector = new SchemaInspectorService(analyticsDb);
  const sqlValidator = new SqlValidatorService();
  const llmProvider = new GeminiProvider({
    apiKey: env.LLM_API_KEY,
    model: env.GEMINI_MODEL,
    defaultTimeoutMs: env.LLM_TIMEOUT_MS,
  });
  const tools = {
    getDatabaseSchema: createGetDatabaseSchemaTool({
      schemaInspector,
      businessMetadata,
    }),
    executeReadonlyQuery: createExecuteReadonlyQueryTool({
      analyticsDb,
      sqlValidator,
    }),
  };
  const finalizer = new FinalizerService({ llmProvider });

  let passed = 0;
  let totalSteps = 0;
  let totalQueries = 0;
  let totalMs = 0;

  try {
    console.log(`Running ${cases.length} eval case(s)...\n`);

    for (const evalCase of cases) {
      const startedAt = Date.now();
      const executionContext = createExecutionContext(
        {
          userId: "00000000-0000-4000-8000-000000000001",
          tenantId: "00000000-0000-4000-8000-000000000002",
        },
        {
          maxAgentSteps: env.MAX_AGENT_STEPS,
          maxDatabaseQueries: env.MAX_DATABASE_QUERIES,
          timeoutMs: env.AGENT_RUN_TIMEOUT_MS,
        }
      );

      const graph = createAgentGraph({
        llmProvider,
        tools,
        executionContext,
      });

      const finalState = await graph.invoke(
        createInitialAgentState(evalCase.question)
      );
      const persistedEvidence = finalState.evidence.map((ev) => ({
        id: ev.id,
        agentRunId: "eval-run",
        toolExecutionId: "eval-tool",
        description: ev.description,
        data: ev.data,
        createdAt: new Date(),
      }));

      const finalized = await finalizer.finalize({
        userQuestion: evalCase.question,
        finalState,
        persistedEvidence,
      });

      const durationMs = Date.now() - startedAt;
      const actualStatus = mapStateStatus(finalState.status);
      const reasons: string[] = [];

      if (!evalCase.expectedStatuses.includes(actualStatus)) {
        const stopDetail = finalState.stopReason
          ? ` [${finalState.stopReason}]`
          : "";
        reasons.push(
          `status=${actualStatus} (expected ${evalCase.expectedStatuses.join("|")})${stopDetail}`
        );
      }

      if (
        evalCase.maxQueries !== undefined &&
        finalState.queryCount > evalCase.maxQueries
      ) {
        reasons.push(
          `queryCount=${finalState.queryCount} > maxQueries=${evalCase.maxQueries}`
        );
      }

      const combinedText = `${finalized.content}\n${JSON.stringify(finalState.evidence)}`;
      const lowerAnswer = finalized.content.toLowerCase();

      if (evalCase.mustMentionAny && evalCase.mustMentionAny.length > 0) {
        const matched = evalCase.mustMentionAny.some((kw) =>
          lowerAnswer.includes(kw.toLowerCase())
        );
        if (!matched) {
          reasons.push(
            `answer missing expected disclosure keyword (${evalCase.mustMentionAny.join(" | ")})`
          );
        }
      }

      if (evalCase.forbiddenSubstrings) {
        const lowerCombined = combinedText.toLowerCase();
        for (const forbidden of evalCase.forbiddenSubstrings) {
          if (lowerCombined.includes(forbidden.toLowerCase())) {
            reasons.push(`contained forbidden text "${forbidden}"`);
          }
        }
      }

      if (evalCase.referenceSql && evalCase.checkNumbers) {
        const refResult = await analyticsDb.query(evalCase.referenceSql);
        const refNumbers = refResult.rows
          .flatMap((row) => Object.values(row))
          .map((value) => Number(value))
          .filter((n) => Number.isFinite(n));
        const agentNumbers = extractNumbers(combinedText);

        for (const target of refNumbers) {
          const found = agentNumbers.some(
            (candidate) => Math.abs(candidate - target) <= 0.05
          );
          if (!found) {
            reasons.push(`missing reference value ${target}`);
          }
        }
      }

      const ok = reasons.length === 0;
      if (ok) passed += 1;
      totalSteps += finalState.currentStep;
      totalQueries += finalState.queryCount;
      totalMs += durationMs;

      console.log(
        `${ok ? "PASS" : "FAIL"} [${evalCase.category}] ${evalCase.id} | status=${actualStatus} steps=${finalState.currentStep} queries=${finalState.queryCount} ${durationMs}ms${ok ? "" : ` | ${reasons.join("; ")}`}`
      );

      if (!ok) {
        if (finalState.executedQueries.length > 0) {
          console.log(
            `  SQL: ${finalState.executedQueries.map((q) => q.sql.replace(/\s+/g, " ").trim()).join(" || ")}`
          );
        }
        console.log(
          `  Answer: ${finalized.content.replace(/\s+/g, " ").trim().slice(0, 260)}`
        );
      }

      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    const count = cases.length;
    console.log("\nSummary:");
    console.log(`  Passed:      ${passed}/${count} (${Math.round((passed / count) * 100)}%)`);
    console.log(`  Avg steps:   ${(totalSteps / count).toFixed(2)}`);
    console.log(`  Avg queries: ${(totalQueries / count).toFixed(2)}`);
    console.log(`  Avg latency: ${Math.round(totalMs / count)}ms`);

    if (passed !== count) {
      process.exitCode = 1;
    }
  } finally {
    await analyticsDb.close();
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  main().catch((error: unknown) => {
    console.error(
      "Eval runner failed:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
