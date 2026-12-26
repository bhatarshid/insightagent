import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import {
  UnauthorizedError,
  ValidationError,
} from "../common/errors/app-error.js";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import type { AgentMessageService } from "../services/agent-message.service.js";
import type { ConversationService } from "../services/conversation.service.js";
import {
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  sendMessageSchema,
} from "../validators/conversation.validator.js";

function requireAuth(req: Request): AuthenticatedUser {
  if (!req.auth) {
    throw new UnauthorizedError("Authentication required", "UNAUTHORIZED");
  }

  return req.auth;
}

function parseOrThrow<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown
): z.infer<TSchema> {
  const result = schema.safeParse(input);

  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new ValidationError(message, "VALIDATION_ERROR");
  }

  return result.data;
}

export function createConversationController(
  conversationService: ConversationService,
  agentMessageService?: AgentMessageService
) {
  return {
    create: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        const body = parseOrThrow(createConversationSchema, req.body);

        const conversation = await conversationService.createConversation(
          auth,
          body
        );

        res.status(201).json({ data: conversation });
      } catch (error) {
        next(error);
      }
    },

    list: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        const query = parseOrThrow(listConversationsQuerySchema, req.query);

        const conversations = await conversationService.listConversations(
          auth,
          query
        );

        res.status(200).json({
          data: conversations,
          pagination: {
            limit: query.limit,
            offset: query.offset,
            count: conversations.length,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    getById: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        const params = parseOrThrow(conversationIdParamSchema, req.params);

        const conversation = await conversationService.getConversation(
          auth,
          params.conversationId
        );

        res.status(200).json({ data: conversation });
      } catch (error) {
        next(error);
      }
    },

    archive: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        const params = parseOrThrow(conversationIdParamSchema, req.params);

        const conversation = await conversationService.archiveConversation(
          auth,
          params.conversationId
        );

        res.status(200).json({ data: conversation });
      } catch (error) {
        next(error);
      }
    },

    listMessages: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        const params = parseOrThrow(conversationIdParamSchema, req.params);
        const query = parseOrThrow(listMessagesQuerySchema, req.query);

        const messages = await conversationService.listMessages(
          auth,
          params.conversationId,
          query
        );

        res.status(200).json({
          data: messages,
          pagination: {
            limit: query.limit,
            offset: query.offset,
            count: messages.length,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    sendMessage: async (
      req: Request,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const auth = requireAuth(req);
        if (!agentMessageService) {
          throw new Error("Agent message service is not configured");
        }

        const params = parseOrThrow(conversationIdParamSchema, req.params);
        const body = parseOrThrow(sendMessageSchema, req.body);

        const result = await agentMessageService.handleUserMessage(
          auth,
          params.conversationId,
          body.content
        );

        res.status(201).json({ data: result });
      } catch (error) {
        next(error);
      }
    },
  };
}
