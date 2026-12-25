import type { Router } from "express";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { AppDatabase } from "./infrastructure/database/app-database.js";
import { createLogger } from "./infrastructure/logging/logger.js";
import { createAuthMiddleware } from "./middleware/auth.middleware.js";
import { ConversationRepository } from "./repositories/conversation.repository.js";
import { MessageRepository } from "./repositories/message.repository.js";
import { TenantRepository } from "./repositories/tenant.repository.js";
import { UserRepository } from "./repositories/user.repository.js";
import { createConversationRouter } from "./routes/conversation.routes.js";
import { ConversationService } from "./services/conversation.service.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

function startServer(): void {
  const env = getEnv();
  const logger = createLogger(env);

  let appDb: AppDatabase | undefined;
  let conversationRouter: Router | undefined;

  if (env.APP_DATABASE_URL && env.JWT_SECRET) {
    appDb = new AppDatabase({ connectionString: env.APP_DATABASE_URL }, logger);
    const tenantRepository = new TenantRepository(appDb);
    const userRepository = new UserRepository(appDb);
    const conversationRepository = new ConversationRepository(appDb);
    const messageRepository = new MessageRepository(appDb);

    const authMiddleware = createAuthMiddleware({
      jwtConfig: {
        secret: env.JWT_SECRET,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      },
      tenantRepository,
      userRepository,
    });

    const conversationService = new ConversationService({
      conversationRepository,
      messageRepository,
    });

    conversationRouter = createConversationRouter({
      authMiddleware,
      conversationService,
    });
  } else {
    logger.warn(
      "APP_DATABASE_URL or JWT_SECRET is not set; conversation API routes are disabled"
    );
  }

  const app = createApp({ env, logger, conversationRouter });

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
      const finalize = async (): Promise<void> => {
        if (appDb) {
          await appDb.close();
        }
        clearTimeout(forceExitTimer);
        if (err) {
          logger.error({ err }, "Error while closing HTTP server");
          process.exit(1);
        }
        logger.info("Server stopped");
        process.exit(0);
      };

      void finalize();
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
