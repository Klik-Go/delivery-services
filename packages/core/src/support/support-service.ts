import type {
  SupportMessageStatus,
  SupportSendInput,
  SupportSheetCopy,
  SupportTopic,
} from "@klikgo/types";
import type { IRateLimiter, RateLimitRule } from "../auth/ports";
import type { SessionUser } from "../auth/session-user";
import type { ConsoleAccess } from "../ops/console-access";
import type { Clock } from "../ports/clock";
import type { Logger } from "../ports/logger";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  UnauthorizedError,
  type AppError,
} from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type {
  ISupportMessageRepository,
  ISupportSheet,
  SupportMessageRecord,
  SupportOrderOption,
} from "./ports";

/** Messages one customer may send per hour (a person with a problem rarely needs more). */
export const SUPPORT_SEND_LIMIT: RateLimitRule = { limit: 5, windowSeconds: 3600 };
/** How many recent orders the form offers in "Which order?". */
export const SUPPORT_ORDER_CHOICES = 10;
/** How many of their own messages the form lists under "Your messages". */
export const SUPPORT_MY_MESSAGES = 20;
/** The console inbox shows at most this many messages per tab. */
export const SUPPORT_INBOX_LIMIT = 200;

/** A message as the customer who sent it sees it (no staff notes). */
export interface SupportMessageView {
  readonly id: string;
  readonly code: string;
  readonly topic: SupportTopic;
  readonly orderId: string | null;
  readonly orderCode: string | null;
  readonly body: string;
  readonly status: SupportMessageStatus;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
}

/** What the "Get help" form needs: the customer's recent orders and their earlier messages. */
export interface SupportFormView {
  readonly orders: readonly SupportOrderOption[];
  readonly messages: readonly SupportMessageView[];
}

/** A message in the console inbox. */
export interface SupportInboxEntry {
  readonly id: string;
  readonly code: string;
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  readonly orderId: string | null;
  readonly orderCode: string | null;
  readonly topic: SupportTopic;
  readonly body: string;
  readonly status: SupportMessageStatus;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
  readonly resolution: string | null;
  readonly sheetCopy: SupportSheetCopy;
}

/** The first word of a profile name, for the Sheet (no surnames leave the app). */
export function firstNameOf(fullName: string | null): string | null {
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? first : null;
}

function toView(record: SupportMessageRecord): SupportMessageView {
  return {
    id: record.id,
    code: record.code,
    topic: record.topic,
    orderId: record.orderId,
    orderCode: record.orderCode,
    body: record.body,
    status: record.status,
    createdAt: record.createdAt,
    resolvedAt: record.resolvedAt,
  };
}

function toInbox(record: SupportMessageRecord): SupportInboxEntry {
  return {
    id: record.id,
    code: record.code,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    orderId: record.orderId,
    orderCode: record.orderCode,
    topic: record.topic,
    body: record.body,
    status: record.status,
    createdAt: record.createdAt,
    resolvedAt: record.resolvedAt,
    resolution: record.resolution,
    sheetCopy: record.sheetCopy,
  };
}

/**
 * The in-app "Get help" form (Phase 14.5): a signed-in customer writes to KlikGo support, about
 * one of their own orders or in general. Each message is kept for the console's Support inbox
 * and copied to the owner's Google Sheet when one is set up. A Sheet that is off or failing never
 * stops the message from being saved; the console can try a failed copy again.
 */
export class SupportService {
  constructor(
    private readonly deps: {
      messages: ISupportMessageRepository;
      sheet: ISupportSheet;
      access: ConsoleAccess;
      rateLimiter: IRateLimiter;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  /** The form's choices: recent orders to pick from, and the customer's earlier messages. */
  async form(user: SessionUser | null): Promise<Result<SupportFormView, AppError>> {
    const customer = this.customer(user);
    if (!customer.ok) return customer;
    const [orders, messages] = await Promise.all([
      this.deps.messages.recentOrders(customer.value.id, SUPPORT_ORDER_CHOICES),
      this.deps.messages.mine(customer.value.id, SUPPORT_MY_MESSAGES),
    ]);
    return ok({ orders, messages: messages.map(toView) });
  }

  /** Saves one message, then copies it to the Sheet (best effort). */
  async send(
    user: SessionUser | null,
    input: SupportSendInput,
  ): Promise<Result<SupportMessageView, AppError>> {
    const customer = this.customer(user);
    if (!customer.ok) return customer;
    const sender = customer.value;

    let zoneId: string | null = null;
    if (input.orderId) {
      const order = await this.deps.messages.orderFacts(input.orderId);
      // Someone else's order reads as missing, so order ids cannot be probed.
      if (!order || order.customerId !== sender.id) {
        return err(new NotFoundError("Order", input.orderId));
      }
      zoneId = order.zoneId;
    }

    const limit = await this.deps.rateLimiter.hit(`support:send:${sender.id}`, SUPPORT_SEND_LIMIT);
    if (!limit.allowed) {
      return err(
        new RateLimitedError(
          "You've sent a few messages already. We'll get back to you soon; please try again later.",
          limit.retryAfterSeconds,
        ),
      );
    }

    const saved = await this.deps.messages.create({
      customerId: sender.id,
      orderId: input.orderId ?? null,
      zoneId,
      topic: input.topic,
      body: input.body,
    });
    this.deps.logger.info("support.message_received", {
      supportMessageId: saved.id,
      topic: saved.topic,
      ...(saved.orderId ? { orderId: saved.orderId } : {}),
    });
    const copied = await this.copy(saved);
    return ok(toView({ ...saved, sheetCopy: copied }));
  }

  /** The console's Support inbox, limited to the zones a coordinator runs. */
  async inbox(
    user: SessionUser | null,
    status: SupportMessageStatus,
  ): Promise<Result<SupportInboxEntry[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const rows = await this.deps.messages.inbox(allowed.value.scope, status, SUPPORT_INBOX_LIMIT);
    return ok(rows.map(toInbox));
  }

  /** Marks a message resolved with a short note of what was done (audited). */
  async resolve(
    user: SessionUser | null,
    messageId: string,
    resolution: string,
  ): Promise<Result<SupportInboxEntry, AppError>> {
    const found = await this.visible(user, messageId);
    if (!found.ok) return found;
    const { staff, record } = found.value;
    if (
      !(await this.deps.messages.resolve(messageId, staff.id, resolution, this.deps.clock.now()))
    ) {
      return err(new ConflictError("This message was already resolved."));
    }
    await this.deps.access.record(
      staff,
      "support.resolve",
      { type: "support_messages", id: messageId },
      { code: record.code, ...(record.orderId ? { orderId: record.orderId } : {}) },
    );
    const updated = await this.deps.messages.message(messageId);
    return updated ? ok(toInbox(updated)) : err(new NotFoundError("Support message", messageId));
  }

  /** Tries the Sheet copy again for a message that failed (or was saved before the Sheet was on). */
  async copyAgain(
    user: SessionUser | null,
    messageId: string,
  ): Promise<Result<SupportInboxEntry, AppError>> {
    const found = await this.visible(user, messageId);
    if (!found.ok) return found;
    const { staff, record } = found.value;
    if (record.sheetCopy === "copied") {
      return err(new ConflictError("This message is already in the Sheet."));
    }
    const copied = await this.copy(record);
    if (copied === "off") {
      return err(
        new ConflictError("The Google Sheet isn't set up yet, so there is nowhere to copy it."),
      );
    }
    await this.deps.access.record(
      staff,
      "support.sheet_copy",
      { type: "support_messages", id: messageId },
      { code: record.code, result: copied },
    );
    return ok(toInbox({ ...record, sheetCopy: copied }));
  }

  private async copy(record: SupportMessageRecord): Promise<SupportSheetCopy> {
    let result;
    try {
      result = await this.deps.sheet.append({
        code: record.code,
        receivedAt: record.createdAt,
        topic: record.topic,
        orderCode: record.orderCode,
        firstName: firstNameOf(record.customerName),
        body: record.body,
      });
    } catch (error: unknown) {
      result = {
        status: "failed" as const,
        reason: error instanceof Error ? error.name : "unknown error",
      };
    }
    if (result.status === "off") return "off";
    await this.deps.messages.setSheetCopy(record.id, result.status, this.deps.clock.now());
    if (result.status === "failed") {
      this.deps.logger.warn("support.sheet_copy_failed", {
        supportMessageId: record.id,
        reason: result.reason,
      });
    }
    return result.status;
  }

  /** A message this staff member may see; another zone's (or a zone-less one, for coordinators) reads as missing. */
  private async visible(
    user: SessionUser | null,
    messageId: string,
  ): Promise<Result<{ staff: SessionUser; record: SupportMessageRecord }, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const { scope, user: staff } = allowed.value;
    const record = await this.deps.messages.message(messageId);
    const inScope =
      record !== null &&
      (scope === "all" || (record.zoneId !== null && scope.includes(record.zoneId)));
    if (!record || !inScope) return err(new NotFoundError("Support message", messageId));
    return ok({ staff, record });
  }

  private customer(user: SessionUser | null): Result<SessionUser, AppError> {
    if (!user) return err(new UnauthorizedError("Sign in to send us a message."));
    if (!user.roles.some((grant) => grant.role === "customer")) return err(new ForbiddenError());
    return ok(user);
  }
}
