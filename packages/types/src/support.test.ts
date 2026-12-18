import { describe, expect, it } from "vitest";
import {
  SUPPORT_MESSAGE_MAX,
  SupportInboxQuerySchema,
  SupportResolveSchema,
  SupportSendSchema,
} from "./support";

describe("support schemas", () => {
  it("trims a message, keeps line breaks and takes an optional order", () => {
    expect(
      SupportSendSchema.parse({ topic: "rider", body: "  The rider left\r\nmy food outside \t" }),
    ).toEqual({ topic: "rider", body: "The rider left\nmy food outside" });
    const orderId = "6f1c2f9e-6a6b-4c49-9a33-4cb6b4b7a0a1";
    expect(
      SupportSendSchema.parse({ orderId, topic: "order_problem", body: "Missing one drink" }),
    ).toEqual({ orderId, topic: "order_problem", body: "Missing one drink" });
  });

  it("refuses a too short, too long or hidden-character message", () => {
    expect(SupportSendSchema.safeParse({ topic: "other", body: "  help  " }).success).toBe(false);
    expect(
      SupportSendSchema.safeParse({ topic: "other", body: "a".repeat(SUPPORT_MESSAGE_MAX + 1) })
        .success,
    ).toBe(false);
    expect(
      SupportSendSchema.safeParse({ topic: "other", body: "Please help\u0007 me now" }).success,
    ).toBe(false);
  });

  it("refuses an unknown topic, a bad order id or extra fields", () => {
    expect(
      SupportSendSchema.safeParse({ topic: "refund", body: "Where is my money" }).success,
    ).toBe(false);
    expect(
      SupportSendSchema.safeParse({ orderId: "KG-ABC123", topic: "other", body: "Where is it?" })
        .success,
    ).toBe(false);
    expect(
      SupportSendSchema.safeParse({ topic: "other", body: "Where is it now?", phone: "0917" })
        .success,
    ).toBe(false);
  });

  it("lists open messages unless asked for resolved ones", () => {
    expect(SupportInboxQuerySchema.parse({})).toEqual({ status: "open" });
    expect(SupportInboxQuerySchema.parse({ status: "resolved" })).toEqual({ status: "resolved" });
    expect(SupportInboxQuerySchema.safeParse({ status: "all" }).success).toBe(false);
  });

  it("needs a short note to resolve", () => {
    expect(SupportResolveSchema.safeParse({ resolution: " ok " }).success).toBe(false);
    expect(SupportResolveSchema.parse({ resolution: " Refunded the drink " })).toEqual({
      resolution: "Refunded the drink",
    });
  });
});
