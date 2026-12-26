import { z } from "zod";

export const conversationIdParamSchema = z.object({
  conversationId: z.string().uuid("conversationId must be a valid UUID"),
});

export const createConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "title must not be empty")
      .max(255, "title must be at most 255 characters"),
  })
  .strict();

export const listConversationsQuerySchema = z.object({
  status: z.enum(["active", "archived"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const listMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "content must not be empty")
      .max(4000, "content must be at most 4000 characters"),
  })
  .strict();

export type ConversationIdParam = z.infer<typeof conversationIdParamSchema>;
export type CreateConversationDto = z.infer<typeof createConversationSchema>;
export type ListConversationsQueryDto = z.infer<
  typeof listConversationsQuerySchema
>;
export type ListMessagesQueryDto = z.infer<typeof listMessagesQuerySchema>;
export type SendMessageDto = z.infer<typeof sendMessageSchema>;
