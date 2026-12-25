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
