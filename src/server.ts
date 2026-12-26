import type { Router } from "express";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { AnalyticsDatabase } from "./infrastructure/database/analytics-database.js";
import { AppDatabase } from "./infrastructure/database/app-database.js";
import { GeminiProvider } from "./infrastructure/llm/gemini.provider.js";
import { createLogger } from "./infrastructure/logging/logger.js";
import { createAuthMiddleware } from "./middleware/auth.middleware.js";
import { AgentDecisionRepository } from "./repositories/agent-decision.repository.js";
import { AgentRunRepository } from "./repositories/agent-run.repository.js";
import { ConversationRepository } from "./repositories/conversation.repository.js";
import { EvidenceRepository } from "./repositories/evidence.repository.js";
import { FindingEvidenceRepository } from "./repositories/finding-evidence.repository.js";
import { FindingRepository } from "./repositories/finding.repository.js";
import { MessageRepository } from "./repositories/message.repository.js";
import { TenantRepository } from "./repositories/tenant.repository.js";
import { ToolExecutionRepository } from "./repositories/tool-execution.repository.js";
import { UserRepository } from "./repositories/user.repository.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createConversationRouter } from "./routes/conversation.routes.js";
import { AgentMessageService } from "./services/agent-message.service.js";
import { AgentRunService } from "./services/agent-run.service.js";
import { loadBusinessMetadata } from "./services/business-metadata.loader.js";
import { ConversationContextLoader } from "./services/conversation-context.loader.js";
import { ConversationService } from "./services/conversation.service.js";
import { EvidenceFindingService } from "./services/evidence-finding.service.js";
import { FinalizerService } from "./services/finalizer.service.js";
import { SchemaInspectorService } from "./services/schema-inspector.service.js";
import { SqlValidatorService } from "./services/sql-validator.service.js";
import { createExecuteReadonlyQueryTool } from "./tools/database/execute-readonly-query.tool.js";
import { createGetDatabaseSchemaTool } from "./tools/schema/get-database-schema.tool.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function startServer(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env);

  let appDb: AppDatabase | undefined;
  let analyticsDb: AnalyticsDatabase | undefined;
  let authRouter: Router | undefined;
  let conversationRouter: Router | undefined;

  if (env.APP_DATABASE_URL && env.JWT_SECRET) {
    appDb = new AppDatabase({ connectionString: env.APP_DATABASE_URL }, logger);
    const tenantRepository = new TenantRepository(appDb);
    const userRepository = new UserRepository(appDb);
    const conversationRepository = new ConversationRepository(appDb);
    const messageRepository = new MessageRepository(appDb);

    const jwtConfig = {
      secret: env.JWT_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    };

    if (env.NODE_ENV !== "production") {
      authRouter = createAuthRouter({
        jwtConfig,
        tenantRepository,
        userRepository,
      });
      logger.warn(
        "Non-production mode: dev auth bootstrap routes mounted at /api/v1/auth"
      );
    }

    const authMiddleware = createAuthMiddleware({
      jwtConfig,
      tenantRepository,
      userRepository,
    });

    const conversationService = new ConversationService({
      conversationRepository,
      messageRepository,
    });

    let agentMessageService: AgentMessageService | undefined;

    if (env.ECOMMERCE_DATABASE_URL && env.LLM_API_KEY) {
      analyticsDb = new AnalyticsDatabase(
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

      const agentRunRepository = new AgentRunRepository(appDb);
      const agentDecisionRepository = new AgentDecisionRepository(appDb);
      const toolExecutionRepository = new ToolExecutionRepository(appDb);
      const evidenceRepository = new EvidenceRepository(appDb);
      const findingRepository = new FindingRepository(appDb);
      const findingEvidenceRepository = new FindingEvidenceRepository(appDb);

      const evidenceFindingService = new EvidenceFindingService({
        evidenceRepository,
        findingRepository,
        findingEvidenceRepository,
      });

      const contextLoader = new ConversationContextLoader({
        conversationRepository,
        messageRepository,
      });

      const agentRunService = new AgentRunService({
        llmProvider,
        tools,
        contextLoader,
        agentRunRepository,
        agentDecisionRepository,
        toolExecutionRepository,
        evidenceFindingService,
      });

      const finalizerService = new FinalizerService({ llmProvider });

      agentMessageService = new AgentMessageService({
        conversationService,
        messageRepository,
        agentRunRepository,
        agentRunService,
        finalizerService,
        budget: {
          maxAgentSteps: env.MAX_AGENT_STEPS,
          maxDatabaseQueries: env.MAX_DATABASE_QUERIES,
          timeoutMs: env.AGENT_RUN_TIMEOUT_MS,
        },
      });
    } else {
      logger.warn(
        "ECOMMERCE_DATABASE_URL or LLM_API_KEY is not set; POST messages agent execution is disabled"
      );
    }

    conversationRouter = createConversationRouter({
      authMiddleware,
      conversationService,
      agentMessageService,
    });
  } else {
    logger.warn(
      "APP_DATABASE_URL or JWT_SECRET is not set; conversation API routes are disabled"
    );
  }

  const app = createApp({ env, logger, authRouter, conversationRouter });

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
        if (analyticsDb) {
          await analyticsDb.close();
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

startServer().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Failed to start server"
  );
  process.exit(1);
});
