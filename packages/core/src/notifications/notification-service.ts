import type { NotificationChannel, OrderStatus } from "@klikgo/types";
import type { IBusinessSettings } from "../ops/business-settings";
import type { Logger } from "../ports/logger";
import type { Centavos } from "../shared/money";
import type {
  INotificationLog,
  INotificationSender,
  IRecipientDirectory,
  NotificationMessage,
  NotificationParams,
  NotificationTemplate,
} from "./ports";
import { renderNotification } from "./templates";

/** How many people of one audience are messaged at once. */
const NOTIFY_BATCH = 10;
/** Which channels carry each message. Channels without a configured sender are skipped. */
export type NotificationPolicy = Readonly<
  Record<NotificationTemplate, readonly NotificationChannel[]>
>;

export const DEFAULT_NOTIFICATION_POLICY: NotificationPolicy = {
  order_new: ["push", "in_app"],
  order_preparing: ["push", "in_app"],
  order_ready: ["push", "in_app"],
  order_rejected: ["push", "in_app"],
  order_cancelled: ["push", "in_app"],
  order_store_timeout: ["push", "in_app"],
  // Stores may have no app open: the SLA reminder is a text message.
  merchant_order_waiting: ["sms"],
  order_unacknowledged: ["push", "in_app"],
  store_strikes: ["push", "in_app"],
  order_rider_assigned: ["push", "in_app"],
  order_picked_up: ["push", "in_app"],
  order_delivered: ["push", "in_app"],
  // Offers last 30 seconds; a text would arrive too late to matter.
  rider_offer: ["push", "in_app"],
  dispatch_unassigned: ["push", "in_app"],
  rider_job_assigned: ["push", "in_app"],
  // New riders may not have the app open yet: a text tells them they can start.
  rider_approved: ["sms", "push", "in_app"],
  // Chat alerts carry the order code, never the message. Customers also get them in the inbox;
  // stores and riders read chats on the order itself.
  order_chat_store: ["push", "in_app"],
  order_chat_rider: ["push", "in_app"],
  chat_store_message: ["push"],
  chat_rider_message: ["push"],
  // Scheduled reports for console users (no email provider yet, OPEN_QUESTIONS Q14).
  report_ready: ["push", "in_app"],
};

/** The order facts a status message needs. */
export interface NotifiableOrder {
  readonly id: string;
  readonly code: string;
  readonly customerId: string;
  /** The store; null for a Pabili order (no store). */
  readonly merchantId: string | null;
  readonly merchantName: string;
  readonly totalCentavos: Centavos;
}

/** Told about every status change a service makes (after it is saved). */
export interface IOrderNotifier {
  statusChanged(
    order: NotifiableOrder,
    to: OrderStatus,
    params?: NotificationParams,
  ): Promise<void>;
}

type Audience = "customer" | "merchant";

/** Who hears about each status, with which message. */
const ON_STATUS: Readonly<
  Partial<Record<OrderStatus, readonly { audience: Audience; template: NotificationTemplate }[]>>
> = {
  placed: [{ audience: "merchant", template: "order_new" }],
  preparing: [{ audience: "customer", template: "order_preparing" }],
  ready: [{ audience: "customer", template: "order_ready" }],
  rejected: [{ audience: "customer", template: "order_rejected" }],
  picked_up: [{ audience: "customer", template: "order_picked_up" }],
  delivered: [{ audience: "customer", template: "order_delivered" }],
  cancelled: [
    { audience: "customer", template: "order_cancelled" },
    { audience: "merchant", template: "order_cancelled" },
  ],
};

/**
 * Sends Klik Go's messages (docs/BUILD_PLAN.md Phase 6). The policy picks channels per message;
 * each channel is one INotificationSender, so adding email is one more sender and one policy
 * entry. A message that cannot be sent is recorded as failed and logged, never thrown: the order
 * change that caused it has already happened.
 */
export class NotificationService implements IOrderNotifier {
  private readonly senders: ReadonlyMap<NotificationChannel, INotificationSender>;
  private readonly policy: NotificationPolicy;

  constructor(
    private readonly deps: {
      senders: readonly INotificationSender[];
      log: INotificationLog;
      recipients: IRecipientDirectory;
      logger: Logger;
      policy?: NotificationPolicy;
      /** The store's confirm time for "accept it within N minutes" (Phase 14.6). */
      settings?: IBusinessSettings;
    },
  ) {
    this.senders = new Map(deps.senders.map((sender) => [sender.channel, sender]));
    this.policy = deps.policy ?? DEFAULT_NOTIFICATION_POLICY;
  }

  async statusChanged(
    order: NotifiableOrder,
    to: OrderStatus,
    params: NotificationParams = {},
  ): Promise<void> {
    const rules = ON_STATUS[to] ?? [];
    if (rules.length === 0) return;
    const filled: NotificationParams = {
      orderId: order.id,
      code: order.code,
      store: order.merchantName,
      totalCentavos: order.totalCentavos,
      ...(to === "placed" ? await this.confirmMinutes() : {}),
      ...params,
    };
    for (const { audience, template } of rules) {
      let userIds: readonly string[];
      try {
        userIds =
          audience === "customer"
            ? [order.customerId]
            : order.merchantId
              ? await this.deps.recipients.merchantTeam(order.merchantId)
              : []; // A Pabili order has no store team.
      } catch (error) {
        // One audience failing must not stop the other, nor fail the order change.
        this.deps.logger.error("notification.recipients_failed", {
          orderId: order.id,
          template,
          err: errorName(error),
        });
        continue;
      }
      // A store team is told in parallel batches: one slow phone must not hold the order up.
      for (let i = 0; i < userIds.length; i += NOTIFY_BATCH) {
        await Promise.all(
          userIds
            .slice(i, i + NOTIFY_BATCH)
            .map((userId) => this.notify({ userId, template, orderId: order.id, params: filled })),
        );
      }
    }
  }

  /** The store's minutes to confirm, from the admin's settings; the template's default if unknown. */
  private async confirmMinutes(): Promise<NotificationParams> {
    if (!this.deps.settings) return {};
    try {
      const { confirmSeconds } = (await this.deps.settings.current()).orderTimes;
      return { minutes: Math.max(1, Math.ceil(confirmSeconds / 60)) };
    } catch (error) {
      this.deps.logger.error("notification.settings_failed", { err: errorName(error) });
      return {};
    }
  }

  /** Sends one message on every channel its policy names (and that is configured). */
  async notify(message: NotificationMessage): Promise<void> {
    for (const channel of this.policy[message.template]) {
      const sender = this.senders.get(channel);
      if (!sender) continue;
      // A message that cannot be recorded is still sent: the alert matters more than its log row.
      const id = await this.record(message, channel);
      await this.deliver(id, sender, message);
    }
  }

  /** Sends what the database queued (SLA texts and alerts). Returns how many were attempted. */
  async deliverQueued(limit = 50): Promise<number> {
    const queued = await this.deps.log.claimQueued(limit);
    for (const message of queued) {
      const sender = this.senders.get(message.channel);
      if (sender) await this.deliver(message.id, sender, message);
      else await this.finish(message.id, { ok: false, error: "channel not configured" }, message);
    }
    return queued.length;
  }

  /** Starts the log row; null when the log is unavailable (logged, never thrown). */
  private async record(
    message: NotificationMessage,
    channel: NotificationChannel,
  ): Promise<string | null> {
    try {
      return await this.deps.log.start(message, channel);
    } catch (error) {
      this.deps.logger.error("notification.record_failed", {
        orderId: message.orderId,
        template: message.template,
        channel,
        err: errorName(error),
      });
      return null;
    }
  }

  /** Finishes the log row, if there is one; a failing log never stops delivery. */
  private async finish(
    id: string | null,
    outcome: { readonly ok: true } | { readonly ok: false; readonly error: string },
    message: NotificationMessage,
  ): Promise<void> {
    if (id === null) return;
    try {
      await this.deps.log.finish(id, outcome);
    } catch (error) {
      this.deps.logger.error("notification.record_failed", {
        orderId: message.orderId,
        template: message.template,
        err: errorName(error),
      });
    }
  }

  private async deliver(
    id: string | null,
    sender: INotificationSender,
    message: NotificationMessage,
  ): Promise<void> {
    try {
      const sent = await sender.send(message, renderNotification(message.template, message.params));
      await this.finish(
        id,
        sent.ok ? { ok: true } : { ok: false, error: sent.error.code },
        message,
      );
      // NOT_FOUND: nowhere to deliver (no device subscribed, no phone): expected, not a failure.
      if (!sent.ok && sent.error.code !== "NOT_FOUND") {
        this.deps.logger.warn("notification.failed", {
          notificationId: id,
          channel: sender.channel,
          template: message.template,
          code: sent.error.code,
        });
      }
    } catch (error) {
      await this.finish(id, { ok: false, error: "exception" }, message);
      this.deps.logger.error("notification.exception", {
        notificationId: id,
        channel: sender.channel,
        err: error instanceof Error ? error.name : "unknown",
      });
    }
  }
}

/** The error's class name only: messages can carry personal data or credentials. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}
