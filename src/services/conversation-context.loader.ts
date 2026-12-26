import type { AgentMessage } from "../agent/state/agent-state.types.js";
import { NotFoundError } from "../common/errors/app-error.js";
import type { ConversationRepository } from "../repositories/conversation.repository.js";
import type { MessageRepository } from "../repositories/message.repository.js";
import type { TrustedIdentity } from "./conversation.service.js";

export interface ConversationContextResult {
  conversationId: string;
  messages: AgentMessage[];
}

export interface ConversationContextLoaderDependencies {
  conversationRepository: Pick<ConversationRepository, "findByIdForUser">;
  messageRepository: Pick<MessageRepository, "listByConversation">;
  maxMessages?: number;
}

const DEFAULT_MAX_MESSAGES = 10;

export class ConversationContextLoader {
  private readonly conversationRepository: ConversationContextLoaderDependencies["conversationRepository"];
  private readonly messageRepository: ConversationContextLoaderDependencies["messageRepository"];
  private readonly maxMessages: number;

  constructor(deps: ConversationContextLoaderDependencies) {
    this.conversationRepository = deps.conversationRepository;
    this.messageRepository = deps.messageRepository;
    this.maxMessages = deps.maxMessages ?? DEFAULT_MAX_MESSAGES;
  }

  public async loadContext(
    auth: TrustedIdentity,
    conversationId: string,
    excludeMessageId?: string
  ): Promise<ConversationContextResult> {
    const conversation = await this.conversationRepository.findByIdForUser(
      conversationId,
      auth.tenantId,
      auth.userId
    );

    if (!conversation) {
      throw new NotFoundError("Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    const allMessages = await this.messageRepository.listByConversation(
      conversationId,
      100,
      0
    );

    const filtered = excludeMessageId
      ? allMessages.filter((message) => message.id !== excludeMessageId)
      : allMessages;

    const bounded = filtered.slice(-this.maxMessages);

    return {
      conversationId,
      messages: bounded.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    };
  }
}
