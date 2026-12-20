import {
  ChatSendSchema,
  type ChatChannel,
  type ChatSide,
  type OrderStatus,
  type VehicleType,
} from "@klikgo/types";
import type { AuthorizationService } from "../auth/authorization-service";
import type { IRateLimiter, RateLimitRule } from "../auth/ports";
import type { SessionUser } from "../auth/session-user";
import type { IRecipientDirectory, NotificationMessage } from "../notifications/ports";
import type { Clock } from "../ports/clock";
import type { Logger } from "../ports/logger";
import {
  ConflictError,
  NotFoundError,
  RateLimitedError,
  UnauthorizedError,
  ValidationError,
  type AppError,
} from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { hasPhoneNumber, maskPhoneNumbers } from "./phone-mask";
import type { ChatMessageRecord, ChatOrderFacts, IChatRepository, IMessageNotifier } from "./ports";

/** Chats close this long after the order ends (delivered, cancelled, rejected or failed). */
export const CHAT_CLOSE_AFTER_MS = 24 * 60 * 60 * 1000;
/** The customer's chat list shows conversations from this far back (chats are purged after 30 days). */
export const CHAT_LIST_DAYS = 30;
/** At most this many conversations in the chat list. */
export const CHAT_LIST_LIMIT = 50;
/** A conversation shows its newest messages, up to this many. */
export const CHAT_THREAD_LIMIT = 300;
/** Messages one person may send per minute, across all chats. */
export const CHAT_SEND_LIMIT: RateLimitRule = { limit: 20, windowSeconds: 60 };
/** A second message from the same side within this time does not notify again. */
export const CHAT_NOTIFY_QUIET_MS = 2 * 60 * 1000;

/** Statuses while a rider holds the job (they can chat and call while delivering). */
export const RIDER_HOLDS_JOB: readonly OrderStatus[] = [
  "accepted",
  "preparing",
  "ready",
  "picked_up",
];

/** open: messages can be sent. closed: read only (24 hours after the order ended). */
export type ChatState = "open" | "closed";

/** Who is reading: their side, and which rider's conversation they may see. */
interface Viewer {
  readonly side: ChatSide;
  /** A rider sees only their own rider-channel conversation; null sees the whole channel. */
  readonly riderFilter: string | null;
}

/** One message as the reader sees it. */
export interface ChatMessageView {
  readonly id: string;
  readonly side: ChatSide;
  readonly mine: boolean;
  /** As typed for the sender; with phone numbers masked for everyone else (Phase 14.8). */
  readonly body: string;
  /**
   * True when the message holds a phone number: masked here for the reader, or (on the sender's
   * own message) masked for the other side. The screen says so under the bubble.
   */
  readonly numberHidden: boolean;
  readonly createdAt: Date;
}

/** The other person in a conversation, as the reader may see them. */
export interface ChatCounterpart {
  readonly side: ChatSide;
  /** Store name, rider's first name, or null for a customer (never shown to stores or riders). */
  readonly name: string | null;
  readonly vehicleType: VehicleType | null;
  readonly plateNo: string | null;
}

/** A conversation screen. */
export interface ChatThreadView {
  readonly orderId: string;
  readonly code: string;
  readonly channel: ChatChannel;
  readonly mySide: ChatSide;
  readonly orderStatus: OrderStatus;
  readonly itemCount: number;
  readonly counterpart: ChatCounterpart;
  readonly state: ChatState;
  /** When an open chat closes; null while the order is still going. */
  readonly closesAt: Date | null;
  /** True when the reader can call the other person through the private line right now. */
  readonly canCall: boolean;
  readonly messages: readonly ChatMessageView[];
}

/** One conversation on an order, for the order screens' Chat buttons. */
export interface ChatSummary {
  readonly channel: ChatChannel;
  readonly state: ChatState;
  readonly unread: number;
  readonly counterpart: ChatCounterpart;
  readonly canCall: boolean;
}

/** The conversations the reader has on one order. */
export interface OrderChatsSummary {
  readonly orderId: string;
  readonly chats: readonly ChatSummary[];
}

/** One row of the customer's Chats tab. */
export interface ChatListEntry {
  readonly orderId: string;
  readonly code: string;
  readonly channel: ChatChannel;
  readonly name: string | null;
  /** The last message; phone numbers masked unless the customer sent it. */
  readonly preview: string;
  readonly lastFromMe: boolean;
  readonly lastAt: Date;
  readonly unread: number;
  readonly state: ChatState;
}

export interface ChatList {
  readonly entries: readonly ChatListEntry[];
  readonly unread: number;
}

/**
 * Order chats (docs/REDESIGN.md Phase 14.4): customer ↔ store and customer ↔ rider. Only the
 * order's own people take part: the customer, the store's team (with their second sign-in
 * factor) and the rider holding the job, who sees only their own conversation. A chat opens
 * once the order is placed (the rider chat once a rider has it) and closes 24 hours after the
 * order ends. Notifications carry the order code, never the message text. Phone numbers typed
 * into a message are shown masked to everyone but the sender (Phase 14.8), so the private call
 * line stays the only way to reach each other by phone.
 */
export class ChatService {
  constructor(
    private readonly deps: {
      chats: IChatRepository;
      authz: AuthorizationService;
      limiter: IRateLimiter;
      notifier: IMessageNotifier;
      recipients: IRecipientDirectory;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  /** The customer's Chats tab: their conversations, newest first. */
  async list(user: SessionUser | null): Promise<Result<ChatList, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const now = this.deps.clock.now();
    const since = new Date(now.getTime() - CHAT_LIST_DAYS * 24 * 60 * 60 * 1000);
    const records = await this.deps.chats.customerConversations(user.id, since, CHAT_LIST_LIMIT);
    const entries = records.map((record): ChatListEntry => ({
      orderId: record.orderId,
      code: record.code,
      channel: record.channel,
      name: record.counterpartName,
      preview: forReader(record.last.body, record.last.senderSide === "customer"),
      lastFromMe: record.last.senderSide === "customer",
      lastAt: record.last.createdAt,
      unread: record.unread,
      state: stateOf(record.closedAt, now),
    }));
    return ok({ entries, unread: entries.reduce((sum, entry) => sum + entry.unread, 0) });
  }

  /** Unread chat messages across the customer's conversations (the Chats tab badge). */
  async unread(user: SessionUser | null): Promise<Result<number, AppError>> {
    const list = await this.list(user);
    return list.ok ? ok(list.value.unread) : list;
  }

  /** The conversations the reader has on one order (none while it waits for payment). */
  async summary(
    user: SessionUser | null,
    orderId: string,
  ): Promise<Result<OrderChatsSummary, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const facts = await this.deps.chats.facts(orderId);
    if (!facts) return err(new NotFoundError("Order", orderId));
    const channels = (["store", "rider"] as const).filter(
      (channel) => this.viewer(user, facts, channel) !== null,
    );
    if (channels.length === 0 && !this.isParticipant(user, facts)) {
      return err(new NotFoundError("Order", orderId));
    }
    if (facts.status === "awaiting_payment") return ok({ orderId, chats: [] });
    const now = this.deps.clock.now();
    const chats: ChatSummary[] = [];
    for (const channel of channels) {
      const viewer = this.viewer(user, facts, channel);
      if (!viewer) continue;
      const unread = await this.deps.chats.unreadCount(
        orderId,
        channel,
        user.id,
        viewer.side,
        viewer.riderFilter,
      );
      chats.push({
        channel,
        state: stateOf(facts.closedAt, now),
        unread,
        counterpart: counterpartOf(facts, channel, viewer.side),
        canCall: canCall(facts, channel, viewer.side),
      });
    }
    return ok({ orderId, chats });
  }

  /** One conversation with its newest messages (only those after `after`, when given). */
  async thread(
    user: SessionUser | null,
    orderId: string,
    channel: ChatChannel,
    after: Date | null = null,
  ): Promise<Result<ChatThreadView, AppError>> {
    const access = await this.access(user, orderId, channel);
    if (!access.ok) return access;
    const { facts, viewer } = access.value;
    const records = await this.deps.chats.messages(orderId, channel, {
      riderId: viewer.riderFilter,
      after,
      limit: CHAT_THREAD_LIMIT,
    });
    const now = this.deps.clock.now();
    const state = stateOf(facts.closedAt, now);
    return ok({
      orderId,
      code: facts.code,
      channel,
      mySide: viewer.side,
      orderStatus: facts.status,
      itemCount: facts.itemCount,
      counterpart: counterpartOf(facts, channel, viewer.side),
      state,
      closesAt:
        state === "open" && facts.closedAt
          ? new Date(facts.closedAt.getTime() + CHAT_CLOSE_AFTER_MS)
          : null,
      canCall: canCall(facts, channel, viewer.side),
      messages: records.map((record) => toView(record, viewer.side)),
    });
  }

  /** Sends a message in the reader's name and tells the other side (without the text). */
  async send(
    user: SessionUser | null,
    orderId: string,
    channel: ChatChannel,
    rawBody: string,
  ): Promise<Result<ChatMessageView, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const parsed = ChatSendSchema.safeParse({ body: rawBody });
    if (!parsed.success) {
      return err(new ValidationError(parsed.error.issues[0]?.message ?? "Check your message."));
    }
    const decision = await this.deps.limiter.hit(`chat:${user.id}`, CHAT_SEND_LIMIT);
    if (!decision.allowed) {
      return err(
        new RateLimitedError(
          "You're sending messages quickly. Wait a moment, then try again.",
          decision.retryAfterSeconds,
        ),
      );
    }
    const access = await this.access(user, orderId, channel);
    if (!access.ok) return access;
    const { facts, viewer } = access.value;
    if (stateOf(facts.closedAt, this.deps.clock.now()) === "closed") {
      return err(new ConflictError("This chat closed 24 hours after the order ended."));
    }
    const riderId = channel === "rider" ? (facts.rider?.id ?? null) : null;
    const previous = await this.deps.chats.latest(orderId, channel, riderId);
    const saved = await this.deps.chats.append({
      orderId,
      channel,
      riderId,
      senderId: user.id,
      senderSide: viewer.side,
      body: parsed.data.body,
    });
    await this.deps.chats.markRead(orderId, channel, user.id, saved.createdAt);
    const quiet =
      previous !== null &&
      previous.senderSide === viewer.side &&
      saved.createdAt.getTime() - previous.createdAt.getTime() < CHAT_NOTIFY_QUIET_MS;
    if (!quiet) await this.tellOtherSide(facts, channel, viewer.side);
    return ok(toView(saved, viewer.side));
  }

  /** Marks the conversation read up to now. */
  async markRead(
    user: SessionUser | null,
    orderId: string,
    channel: ChatChannel,
  ): Promise<Result<true, AppError>> {
    const access = await this.access(user, orderId, channel);
    if (!access.ok) return access;
    await this.deps.chats.markRead(orderId, channel, access.value.userId, this.deps.clock.now());
    return ok(true);
  }

  private async access(
    user: SessionUser | null,
    orderId: string,
    channel: ChatChannel,
  ): Promise<Result<{ facts: ChatOrderFacts; viewer: Viewer; userId: string }, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const facts = await this.deps.chats.facts(orderId);
    const viewer = facts ? this.viewer(user, facts, channel) : null;
    // Someone outside the conversation learns nothing, not even that the order exists.
    if (!facts || !viewer) return err(new NotFoundError("Chat", `${orderId}/${channel}`));
    if (facts.status === "awaiting_payment") {
      return err(new ConflictError("Chat opens once your order is placed."));
    }
    return ok({ facts, viewer, userId: user.id });
  }

  /** The reader's side in a conversation, or null when they are not part of it. */
  private viewer(user: SessionUser, facts: ChatOrderFacts, channel: ChatChannel): Viewer | null {
    if (channel === "store") {
      if (!facts.merchantId) return null; // A Pabili order has no store.
      if (user.id === facts.customerId) return { side: "customer", riderFilter: null };
      const team =
        user.aal === "aal2" && this.deps.authz.merchantIdsOf(user).includes(facts.merchantId);
      return team ? { side: "store", riderFilter: null } : null;
    }
    if (!facts.rider) return null;
    if (user.id === facts.customerId) return { side: "customer", riderFilter: null };
    if (user.id === facts.rider.userId) return { side: "rider", riderFilter: facts.rider.id };
    return null;
  }

  /** The customer, the store team or the current rider (even before a chat is available). */
  private isParticipant(user: SessionUser, facts: ChatOrderFacts): boolean {
    return (
      user.id === facts.customerId ||
      user.id === facts.rider?.userId ||
      (facts.merchantId !== null &&
        user.aal === "aal2" &&
        this.deps.authz.merchantIdsOf(user).includes(facts.merchantId))
    );
  }

  private async tellOtherSide(
    facts: ChatOrderFacts,
    channel: ChatChannel,
    from: ChatSide,
  ): Promise<void> {
    const base = { orderId: facts.orderId, code: facts.code };
    const messages: NotificationMessage[] = [];
    try {
      if (from !== "customer") {
        messages.push({
          userId: facts.customerId,
          template: from === "store" ? "order_chat_store" : "order_chat_rider",
          orderId: facts.orderId,
          params: from === "store" ? { ...base, store: facts.merchantName ?? "" } : base,
        });
      } else if (channel === "store" && facts.merchantId) {
        for (const userId of await this.deps.recipients.merchantTeam(facts.merchantId)) {
          messages.push({
            userId,
            template: "chat_store_message",
            orderId: facts.orderId,
            params: base,
          });
        }
      } else if (channel === "rider" && facts.rider) {
        messages.push({
          userId: facts.rider.userId,
          template: "chat_rider_message",
          orderId: facts.orderId,
          params: base,
        });
      }
      await Promise.all(messages.map((message) => this.deps.notifier.notify(message)));
    } catch (error) {
      // The message is saved either way; a failed alert must not fail the send.
      this.deps.logger.error("chat.notify_failed", {
        orderId: facts.orderId,
        channel,
        err: error instanceof Error ? error.name : "unknown",
      });
    }
  }
}

function stateOf(closedAt: Date | null, now: Date): ChatState {
  return closedAt && now.getTime() - closedAt.getTime() >= CHAT_CLOSE_AFTER_MS ? "closed" : "open";
}

function canCall(facts: ChatOrderFacts, channel: ChatChannel, side: ChatSide): boolean {
  return (
    channel === "rider" &&
    side !== "store" &&
    facts.rider !== null &&
    RIDER_HOLDS_JOB.includes(facts.status)
  );
}

function counterpartOf(
  facts: ChatOrderFacts,
  channel: ChatChannel,
  side: ChatSide,
): ChatCounterpart {
  if (side !== "customer") {
    return { side: "customer", name: null, vehicleType: null, plateNo: null };
  }
  if (channel === "store") {
    return { side: "store", name: facts.merchantName, vehicleType: null, plateNo: null };
  }
  return {
    side: "rider",
    name: facts.rider?.firstName ?? null,
    vehicleType: facts.rider?.vehicleType ?? null,
    plateNo: facts.rider?.plateNo ?? null,
  };
}

function toView(record: ChatMessageRecord, side: ChatSide): ChatMessageView {
  // Each side is one party: anyone on the store team sees the team's messages as their own.
  const mine = record.senderSide === side;
  return {
    id: record.id,
    side: record.senderSide,
    mine,
    body: forReader(record.body, mine),
    numberHidden: hasPhoneNumber(record.body),
    createdAt: record.createdAt,
  };
}

/**
 * The text a reader may see: the sender keeps what they typed, the other side gets phone numbers
 * masked. Masking happens on every read, not on save, so the rule can change without rewriting
 * stored messages.
 */
function forReader(body: string, mine: boolean): string {
  return mine ? body : maskPhoneNumbers(body);
}
