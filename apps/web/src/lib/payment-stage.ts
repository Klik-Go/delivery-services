import type { OrderView } from "@klikgo/core";

/** What the payment step shows for an order (canvas: Payment). */
export type PaymentStage = "waiting" | "confirming" | "failed" | "received" | null;

/**
 * Picks the payment stage from the order and how the customer came back from the payment page
 * (`?paid=1` or `?cancelled=1`). Cash orders and orders already moving have no payment step,
 * except right after an online payment, when the receipt shows once.
 */
export function paymentStage(
  order: Pick<OrderView, "status" | "paymentStatus" | "paymentMethod">,
  returned: "paid" | "cancelled" | null,
): PaymentStage {
  if (order.paymentMethod === "cod") return null;
  if (order.status === "awaiting_payment") {
    if (order.paymentStatus === "failed" || returned === "cancelled") return "failed";
    if (returned === "paid") return "confirming";
    return "waiting";
  }
  if (returned === "paid" && order.paymentStatus === "paid") return "received";
  return null;
}
