import { describe, expect, it } from "vitest";
import {
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
} from "../../../src/validators/conversation.validator.js";

describe("conversation validators", () => {
  it("validates UUID conversationId params", () => {
    const valid = conversationIdParamSchema.safeParse({
      conversationId: "11111111-1111-4111-8111-111111111111",
    });
    expect(valid.success).toBe(true);

    const invalid = conversationIdParamSchema.safeParse({
      conversationId: "not-a-uuid",
    });
    expect(invalid.success).toBe(false);
  });

  it("trims valid titles and rejects empty, overlong, or extra fields", () => {
    const valid = createConversationSchema.safeParse({
      title: "  Q4 Revenue Analysis  ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.title).toBe("Q4 Revenue Analysis");
    }

    expect(createConversationSchema.safeParse({ title: "   " }).success).toBe(
      false
    );
    expect(
      createConversationSchema.safeParse({ title: "a".repeat(256) }).success
    ).toBe(false);
    expect(
      createConversationSchema.safeParse({
        title: "Attempt override",
        tenantId: "22222222-2222-4222-8222-222222222222",
      }).success
    ).toBe(false);
  });

  it("applies pagination defaults and validates bounds", () => {
    expect(listConversationsQuerySchema.parse({})).toEqual({
      status: undefined,
      limit: 20,
      offset: 0,
    });

    expect(
      listConversationsQuerySchema.parse({
        status: "archived",
        limit: "10",
        offset: "5",
      })
    ).toEqual({
      status: "archived",
      limit: 10,
      offset: 5,
    });

    expect(
      listConversationsQuerySchema.safeParse({ limit: 101 }).success
    ).toBe(false);
    expect(
      listConversationsQuerySchema.safeParse({ status: "deleted" }).success
    ).toBe(false);

    expect(listMessagesQuerySchema.parse({})).toEqual({
      limit: 50,
      offset: 0,
    });
    expect(listMessagesQuerySchema.safeParse({ offset: -1 }).success).toBe(
      false
    );
  });
});
