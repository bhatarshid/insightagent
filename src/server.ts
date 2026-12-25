import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { createLogger } from "./infrastructure/logging/logger.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

function startServer(): void {
  const env = getEnv();
  const logger = createLogger(env);
  const app = createApp({ env, logger });

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Server started");
  });

  let isShuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info({ signal }, "Shutting down server gracefully");

    const forceExitTimer = setTimeout(() => {
      logger.error("Graceful shutdown timed out, forcing exit");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    server.close((err) => {
      clearTimeout(forceExitTimer);
      if (err) {
        logger.error({ err }, "Error while closing HTTP server");
        process.exit(1);
      }
      logger.info("Server stopped");
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

try {
  startServer();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Failed to start server"
  );
  process.exit(1);
}
