import { describe, expect, it } from "vitest";
import { paymentStage } from "./payment-stage";

const online = {
  paymentMethod: "gcash",
  paymentStatus: "pending",
  status: "awaiting_payment",
} as const;

describe("paymentStage", () => {
  it("waits for the wallet while the order awaits payment", () => {
    expect(paymentStage(online, null)).toBe("waiting");
  });

  it("confirms after the customer comes back from a finished payment", () => {
    expect(paymentStage(online, "paid")).toBe("confirming");
  });

  it("offers a retry when the payment was cancelled or failed", () => {
    expect(paymentStage(online, "cancelled")).toBe("failed");
    expect(paymentStage({ ...online, paymentStatus: "failed" }, null)).toBe("failed");
  });

  it("shows the receipt once the payment is in and the order moved on", () => {
    expect(paymentStage({ ...online, status: "placed", paymentStatus: "paid" }, "paid")).toBe(
      "received",
    );
    expect(paymentStage({ ...online, status: "placed", paymentStatus: "paid" }, null)).toBeNull();
  });

  it("has no payment step for cash on delivery", () => {
    expect(paymentStage({ ...online, paymentMethod: "cod" }, null)).toBeNull();
  });
});
