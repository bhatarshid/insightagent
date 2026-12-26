import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "../../../src/common/errors/app-error.js";
import { ConversationContextLoader } from "../../../src/services/conversation-context.loader.js";

const auth = { userId: "u-1", tenantId: "t-1" };
const now = new Date("2026-01-01T00:00:00.000Z");

describe("ConversationContextLoader", () => {
  it("throws NotFoundError when conversation is not owned by the authenticated user", async () => {
    const loader = new ConversationContextLoader({
      conversationRepository: {
        findByIdForUser: vi.fn().mockResolvedValueOnce(null),
      },
      messageRepository: {
        listByConversation: vi.fn(),
      },
    });

    await expect(
      loader.loadContext(auth, "conv-other")
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("excludes the current message and bounds history to maxMessages", async () => {
    const loader = new ConversationContextLoader({
      conversationRepository: {
        findByIdForUser: vi.fn().mockResolvedValueOnce({
          id: "conv-1",
          tenantId: auth.tenantId,
          userId: auth.userId,
          title: "Analysis",
          status: "active",
          createdAt: now,
          updatedAt: now,
        }),
      },
      messageRepository: {
        listByConversation: vi.fn().mockResolvedValueOnce([
          { id: "m-1", conversationId: "conv-1", role: "user", content: "Q1", metadata: {}, createdAt: now },
          { id: "m-2", conversationId: "conv-1", role: "assistant", content: "A1", metadata: {}, createdAt: now },
          { id: "m-3", conversationId: "conv-1", role: "user", content: "Q2", metadata: {}, createdAt: now },
          { id: "m-4", conversationId: "conv-1", role: "user", content: "Current", metadata: {}, createdAt: now },
        ]),
      },
      maxMessages: 2,
    });

    const context = await loader.loadContext(auth, "conv-1", "m-4");

    expect(context.messages).toEqual([
      { role: "assistant", content: "A1" },
      { role: "user", content: "Q2" },
    ]);
  });
});
