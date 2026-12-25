import { describe, expect, it, vi } from "vitest";
import {
  BadRequestError,
  NotFoundError,
} from "../../../src/common/errors/app-error.js";
import { ConversationService } from "../../../src/services/conversation.service.js";

const auth = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
};

const now = new Date("2026-01-01T00:00:00.000Z");

const activeConversation = {
  id: "33333333-3333-4333-8333-333333333333",
  tenantId: auth.tenantId,
  userId: auth.userId,
  title: "Sales Q1",
  status: "active" as const,
  createdAt: now,
  updatedAt: now,
};

function createService() {
  const conversationRepository = {
    create: vi.fn(),
    findByIdForUser: vi.fn(),
    listByUser: vi.fn(),
    archive: vi.fn(),
  };
  const messageRepository = {
    create: vi.fn(),
    listByConversation: vi.fn(),
  };

  return {
    service: new ConversationService({
      conversationRepository,
      messageRepository,
    }),
    conversationRepository,
    messageRepository,
  };
}

describe("ConversationService", () => {
  it("creates conversations using trusted auth identity", async () => {
    const { service, conversationRepository } = createService();
    conversationRepository.create.mockResolvedValueOnce(activeConversation);

    const created = await service.createConversation(auth, {
      title: "Sales Q1",
    });

    expect(conversationRepository.create).toHaveBeenCalledWith({
      tenantId: auth.tenantId,
      userId: auth.userId,
      title: "Sales Q1",
    });
    expect(created).toEqual(activeConversation);
  });

  it("throws NotFoundError when conversation does not belong to user/tenant", async () => {
    const { service, conversationRepository } = createService();
    conversationRepository.findByIdForUser.mockResolvedValueOnce(null);

    await expect(
      service.getConversation(auth, activeConversation.id)
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("archives a conversation owned by the user/tenant", async () => {
    const { service, conversationRepository } = createService();
    conversationRepository.archive.mockResolvedValueOnce({
      ...activeConversation,
      status: "archived",
    });

    const result = await service.archiveConversation(
      auth,
      activeConversation.id
    );

    expect(conversationRepository.archive).toHaveBeenCalledWith(
      activeConversation.id,
      auth.tenantId,
      auth.userId
    );
    expect(result.status).toBe("archived");
  });

  it("checks ownership before listing messages", async () => {
    const { service, conversationRepository, messageRepository } =
      createService();
    conversationRepository.findByIdForUser.mockResolvedValueOnce(null);

    await expect(
      service.listMessages(auth, activeConversation.id, {
        limit: 50,
        offset: 0,
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(messageRepository.listByConversation).not.toHaveBeenCalled();
  });

  it("lists messages after confirming ownership", async () => {
    const { service, conversationRepository, messageRepository } =
      createService();
    conversationRepository.findByIdForUser.mockResolvedValueOnce(
      activeConversation
    );
    messageRepository.listByConversation.mockResolvedValueOnce([]);

    const messages = await service.listMessages(auth, activeConversation.id, {
      limit: 20,
      offset: 0,
    });

    expect(messageRepository.listByConversation).toHaveBeenCalledWith(
      activeConversation.id,
      20,
      0
    );
    expect(messages).toEqual([]);
  });

  it("rejects adding a user message to an archived conversation", async () => {
    const { service, conversationRepository, messageRepository } =
      createService();
    conversationRepository.findByIdForUser.mockResolvedValueOnce({
      ...activeConversation,
      status: "archived",
    });

    await expect(
      service.addUserMessage(auth, activeConversation.id, "Follow-up?")
    ).rejects.toBeInstanceOf(BadRequestError);

    expect(messageRepository.create).not.toHaveBeenCalled();
  });
});
