import dotenv from "dotenv";
import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const postgresUrlSchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .url("must be a valid URL")
    .refine(
      (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
      "must use postgres:// or postgresql:// scheme"
    )
    .optional()
);

export const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "production", "test"]).default("development")
  ),
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("must be an integer")
      .min(1, "must be between 1 and 65535")
      .max(65535, "must be between 1 and 65535")
      .default(3000)
  ),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info")
  ),
  APP_DATABASE_URL: postgresUrlSchema,
  ECOMMERCE_DATABASE_URL: postgresUrlSchema,
  LLM_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["gemini"]).optional()
  ),
  LLM_API_KEY: z.preprocess(
    emptyToUndefined,
    z.string().min(1, "must not be empty").optional()
  ),
  GEMINI_MODEL: z.preprocess(
    emptyToUndefined,
    z.string().min(1, "must not be empty").default("gemini-2.5-flash")
  ),
  LLM_TIMEOUT_MS: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("must be an integer")
      .min(1000, "must be between 1000 and 120000")
      .max(120000, "must be between 1000 and 120000")
      .default(30000)
  ),
  JWT_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().min(32, "must be at least 32 characters").optional()
  ),
  JWT_ISSUER: z.preprocess(
    emptyToUndefined,
    z.string().min(1, "must not be empty").default("insight-agent")
  ),
  JWT_AUDIENCE: z.preprocess(
    emptyToUndefined,
    z.string().min(1, "must not be empty").default("insight-agent-api")
  ),
  MAX_AGENT_STEPS: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("must be an integer")
      .min(1, "must be between 1 and 50")
      .max(50, "must be between 1 and 50")
      .default(10)
  ),
  MAX_DATABASE_QUERIES: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("must be an integer")
      .min(1, "must be between 1 and 50")
      .max(50, "must be between 1 and 50")
      .default(10)
  ),
  AGENT_RUN_TIMEOUT_MS: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int("must be an integer")
      .min(1000, "must be between 1000 and 300000")
      .max(300000, "must be between 1000 and 300000")
      .default(60000)
  ),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return result.data;
}

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    dotenv.config();
    cachedEnv = loadEnv(process.env);
  }

  return cachedEnv;
}
