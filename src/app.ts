import express, { type Application } from "express";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import type { AppEnv } from "./config/env.js";
import { createLogger } from "./infrastructure/logging/logger.js";
import {
  createErrorHandler,
  notFoundHandler,
} from "./middleware/error-handler.middleware.js";
import { requestContextMiddleware } from "./middleware/request-context.middleware.js";
import { createHealthRouter } from "./modules/health/health.routes.js";

export interface CreateAppOptions {
  env: Pick<AppEnv, "LOG_LEVEL" | "NODE_ENV">;
  logger?: Logger;
}

export function createApp(options: CreateAppOptions): Application {
  const logger = options.logger ?? createLogger(options.env);
  const app = express();

  app.disable("x-powered-by");

  app.use(requestContextMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId ?? "",
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.use("/health", createHealthRouter());

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
