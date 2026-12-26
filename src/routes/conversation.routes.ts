import { Router, type RequestHandler } from "express";
import { createConversationController } from "../controllers/conversation.controller.js";
import type { AgentMessageService } from "../services/agent-message.service.js";
import type { ConversationService } from "../services/conversation.service.js";

export interface ConversationRouterDependencies {
  authMiddleware: RequestHandler;
  conversationService: ConversationService;
  agentMessageService?: AgentMessageService;
}

export function createConversationRouter(
  deps: ConversationRouterDependencies
): Router {
  const router = Router();
  const controller = createConversationController(
    deps.conversationService,
    deps.agentMessageService
  );

  router.use(deps.authMiddleware);

  router.post("/", controller.create);
  router.get("/", controller.list);
  router.get("/:conversationId", controller.getById);
  router.delete("/:conversationId", controller.archive);
  router.get("/:conversationId/messages", controller.listMessages);

  if (deps.agentMessageService) {
    router.post("/:conversationId/messages", controller.sendMessage);
  }

  return router;
}
