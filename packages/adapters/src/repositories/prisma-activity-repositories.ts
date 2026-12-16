import {
  NOTIFICATION_TEMPLATES,
  type IInboxRepository,
  type ITransactionRepository,
  type InboxRecord,
  type NotificationParams,
  type NotificationTemplate,
  type TransactionRecord,
  type TransactionState,
} from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import type { OrderStatus, PaymentStatus } from "@klikgo/types";

const isTemplate = (value: string): value is NotificationTemplate =>
  (NOTIFICATION_TEMPLATES as readonly string[]).includes(value);

function paramsOf(payload: unknown): NotificationParams {
  if (typeof payload !== "object" || payload === null) return {};
  return Object.fromEntries(
    Object.entries(payload).filter(
      (entry): entry is [string, string | number] =>
        typeof entry[1] === "string" || typeof entry[1] === "number",
    ),
  );
}

/**
 * The person's in-app messages: `notifications` rows on the in_app channel. Every query filters
 * on the user id (the server connects past RLS, so the scope lives here as well as in policies).
 */
export class PrismaInboxRepository implements IInboxRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async list(userId: string, before: Date | null, limit: number): Promise<InboxRecord[]> {
    const rows = await this.prisma.notifications.findMany({
      where: {
        user_id: userId,
        channel: "in_app",
        ...(before ? { created_at: { lt: before } } : {}),
      },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        template: true,
        payload: true,
        order_id: true,
        created_at: true,
        read_at: true,
      },
    });
    return rows.flatMap((row): InboxRecord[] =>
      isTemplate(row.template)
        ? [
            {
              id: row.id,
              template: row.template,
              params: paramsOf(row.payload),
              orderId: row.order_id,
              createdAt: row.created_at,
              readAt: row.read_at,
            },
          ]
        : [],
    );
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notifications.count({
      where: { user_id: userId, channel: "in_app", read_at: null },
    });
  }

  async markRead(userId: string, ids: readonly string[] | "all", at: Date): Promise<number> {
    const result = await this.prisma.notifications.updateMany({
      where: {
        user_id: userId,
        channel: "in_app",
        read_at: null,
        ...(ids === "all" ? {} : { id: { in: [...ids] } }),
      },
      data: { read_at: at },
    });
    return result.count;
  }
}

const ENDED_UNPAID: readonly OrderStatus[] = ["cancelled", "rejected", "failed_delivery"];

function paymentState(status: PaymentStatus): TransactionState {
  if (status === "paid" || status === "refunded" || status === "partially_refunded") return "done";
  if (status === "failed") return "failed";
  return "pending";
}

/**
 * One customer's money movements, read from their orders: each order's payment (tip inside),
 * refunds paid back, and promo or voucher discounts as savings. Read-only.
 */
export class PrismaTransactionRepository implements ITransactionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async since(customerId: string, since: Date): Promise<TransactionRecord[]> {
    const [orders, refunds] = await Promise.all([
      this.prisma.orders.findMany({
        where: { customer_id: customerId, placed_at: { not: null }, created_at: { gte: since } },
        select: {
          id: true,
          code: true,
          status: true,
          payment_method: true,
          payment_status: true,
          total_centavos: true,
          tip_centavos: true,
          discount_centavos: true,
          placed_at: true,
          delivered_at: true,
          created_at: true,
          merchants: { select: { name: true } },
          payments: { select: { id: true, paid_at: true } },
        },
      }),
      this.prisma.refunds.findMany({
        where: { orders: { customer_id: customerId }, created_at: { gte: since } },
        select: {
          id: true,
          amount_centavos: true,
          status: true,
          created_at: true,
          payment_id: true,
          orders: {
            select: {
              id: true,
              code: true,
              payment_method: true,
              merchants: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const records: TransactionRecord[] = [];
    for (const order of orders) {
      const storeName = order.merchants?.name ?? null;
      // Cash is handed to the rider at the door, so a delivered cash order is paid.
      const cashDelivered = order.payment_method === "cod" && order.status === "delivered";
      const state = cashDelivered ? "done" : paymentState(order.payment_status);
      // A cancelled order that was never paid moved no money.
      if (!(state === "pending" && ENDED_UNPAID.includes(order.status))) {
        records.push({
          id: `payment:${order.id}`,
          kind: "payment",
          orderId: order.id,
          orderCode: order.code,
          storeName,
          method: order.payment_method,
          amountCentavos: order.total_centavos,
          tipCentavos: order.tip_centavos,
          state,
          at:
            order.payments?.paid_at ??
            (cashDelivered ? order.delivered_at : null) ??
            order.placed_at ??
            order.created_at,
        });
      }
      if (order.discount_centavos > 0 && order.status === "delivered") {
        records.push({
          id: `reward:${order.id}`,
          kind: "reward",
          orderId: order.id,
          orderCode: order.code,
          storeName,
          method: null,
          amountCentavos: order.discount_centavos,
          tipCentavos: 0,
          state: "done",
          at: order.delivered_at ?? order.created_at,
        });
      }
    }
    for (const refund of refunds) {
      records.push({
        id: `refund:${refund.id}`,
        kind: "refund",
        orderId: refund.orders.id,
        orderCode: refund.orders.code,
        storeName: refund.orders.merchants?.name ?? null,
        method: refund.orders.payment_method,
        amountCentavos: refund.amount_centavos,
        tipCentavos: 0,
        state:
          refund.status === "succeeded"
            ? "done"
            : refund.status === "failed"
              ? "failed"
              : "pending",
        at: refund.created_at,
      });
    }
    return records;
  }
}
