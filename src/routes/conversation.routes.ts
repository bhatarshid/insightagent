import { Router, type RequestHandler } from "express";
import { createConversationController } from "../controllers/conversation.controller.js";
import type { ConversationService } from "../services/conversation.service.js";

export interface ConversationRouterDependencies {
  authMiddleware: RequestHandler;
  conversationService: ConversationService;
}

export function createConversationRouter(
  deps: ConversationRouterDependencies
): Router {
  const router = Router();
  const controller = createConversationController(deps.conversationService);

  router.use(deps.authMiddleware);

  router.post("/", controller.create);
  router.get("/", controller.list);
  router.get("/:conversationId", controller.getById);
  router.delete("/:conversationId", controller.archive);
  router.get("/:conversationId/messages", controller.listMessages);

  return router;
}
