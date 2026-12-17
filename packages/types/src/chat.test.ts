import { describe, expect, it } from "vitest";
import {
  CHAT_MESSAGE_MAX,
  CallRequestSchema,
  ChatSendSchema,
  ChatThreadParamsSchema,
  ChatThreadQuerySchema,
} from "./chat";

describe("chat schemas", () => {
  it("trims a message and keeps line breaks", () => {
    expect(ChatSendSchema.parse({ body: "  Blue gate\r\nbeside the store \t" })).toEqual({
      body: "Blue gate\nbeside the store",
    });
  });

  it("refuses an empty, too long or hidden-character message", () => {
    expect(ChatSendSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(ChatSendSchema.safeParse({ body: "a".repeat(CHAT_MESSAGE_MAX + 1) }).success).toBe(
      false,
    );
    expect(ChatSendSchema.safeParse({ body: "a".repeat(CHAT_MESSAGE_MAX) }).success).toBe(true);
    expect(ChatSendSchema.safeParse({ body: "hi\u0007" }).success).toBe(false);
    expect(ChatSendSchema.safeParse({ body: "hi", extra: 1 }).success).toBe(false);
  });

  it("accepts only the store and rider conversations of an order", () => {
    const orderId = "5eed0000-0000-4000-8000-0000000000e1";
    expect(ChatThreadParamsSchema.safeParse({ orderId, channel: "rider" }).success).toBe(true);
    expect(ChatThreadParamsSchema.safeParse({ orderId, channel: "support" }).success).toBe(false);
    expect(ChatThreadParamsSchema.safeParse({ orderId: "x", channel: "store" }).success).toBe(
      false,
    );
    expect(ChatThreadQuerySchema.safeParse({ after: "yesterday" }).success).toBe(false);
  });

  it("calls only the rider or the customer", () => {
    expect(CallRequestSchema.safeParse({ to: "rider" }).success).toBe(true);
    expect(CallRequestSchema.safeParse({ to: "customer" }).success).toBe(true);
    expect(CallRequestSchema.safeParse({ to: "store" }).success).toBe(false);
  });
});
