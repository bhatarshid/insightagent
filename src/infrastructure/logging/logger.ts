import pino, { type Logger } from "pino";
import type { AppEnv } from "../../config/env.js";

export type LogConfig = Pick<AppEnv, "LOG_LEVEL" | "NODE_ENV">;

export function createLogger(config: LogConfig): Logger {
  return pino({
    level: config.LOG_LEVEL,
    base: {
      service: "insight-agent",
      env: config.NODE_ENV,
    },
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "password",
        "apiKey",
        "token",
        "*.password",
        "*.apiKey",
        "*.token",
      ],
      censor: "[REDACTED]",
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}
