import {
  BadRequestError,
  NotFoundError,
} from "../common/errors/app-error.js";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import type {
  ConversationRecord,
  ConversationRepository,
} from "../repositories/conversation.repository.js";
import type {
  MessageRecord,
  MessageRepository,
} from "../repositories/message.repository.js";
import type {
  CreateConversationDto,
  ListConversationsQueryDto,
  ListMessagesQueryDto,
} from "../validators/conversation.validator.js";

export type TrustedIdentity = Pick<AuthenticatedUser, "userId" | "tenantId">;

export interface ConversationServiceDependencies {
  conversationRepository: Pick<
    ConversationRepository,
    "create" | "findByIdForUser" | "listByUser" | "archive"
  >;
  messageRepository: Pick<MessageRepository, "create" | "listByConversation">;
}

export class ConversationService {
  private readonly conversationRepository: ConversationServiceDependencies["conversationRepository"];
  private readonly messageRepository: ConversationServiceDependencies["messageRepository"];

  constructor(deps: ConversationServiceDependencies) {
    this.conversationRepository = deps.conversationRepository;
    this.messageRepository = deps.messageRepository;
  }

  public async createConversation(
    auth: TrustedIdentity,
    input: CreateConversationDto
  ): Promise<ConversationRecord> {
    return this.conversationRepository.create({
      tenantId: auth.tenantId,
      userId: auth.userId,
      title: input.title,
    });
  }

  public async listConversations(
    auth: TrustedIdentity,
    query: ListConversationsQueryDto
  ): Promise<ConversationRecord[]> {
    return this.conversationRepository.listByUser(auth.tenantId, auth.userId, {
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
  }

  public async getConversation(
    auth: TrustedIdentity,
    conversationId: string
  ): Promise<ConversationRecord> {
    const conversation = await this.conversationRepository.findByIdForUser(
      conversationId,
      auth.tenantId,
      auth.userId
    );

    if (!conversation) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    return conversation;
  }

  public async archiveConversation(
    auth: TrustedIdentity,
    conversationId: string
  ): Promise<ConversationRecord> {
    const archived = await this.conversationRepository.archive(
      conversationId,
      auth.tenantId,
      auth.userId
    );

    if (!archived) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    return archived;
  }

  public async listMessages(
    auth: TrustedIdentity,
    conversationId: string,
    query: ListMessagesQueryDto
  ): Promise<MessageRecord[]> {
    await this.getConversation(auth, conversationId);

    return this.messageRepository.listByConversation(
      conversationId,
      query.limit,
      query.offset
    );
  }

  public async addUserMessage(
    auth: TrustedIdentity,
    conversationId: string,
    content: string,
    metadata?: Record<string, unknown>
  ): Promise<MessageRecord> {
    const conversation = await this.getConversation(auth, conversationId);

    if (conversation.status !== "active") {
      throw new BadRequestError(
        "Cannot add messages to an archived conversation",
        "CONVERSATION_ARCHIVED"
      );
    }

    return this.messageRepository.create({
      conversationId: conversation.id,
      role: "user",
      content,
      metadata,
    });
  }
}
