import type { ChatChannel, ChatSide } from "@klikgo/types";
import type {
  CallNumbers,
  CallRequestRecord,
  ChatConversationRecord,
  ChatMessageRecord,
  ChatOrderFacts,
  ICallBridge,
  ICallDirectory,
  ICallLog,
  IChatRepository,
  IMessageNotifier,
  NewChatMessage,
} from "../chat/ports";
import type { Clock } from "../ports/clock";
import type { NotificationMessage } from "../notifications/ports";
import { AppError, ServiceUnavailableError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";

const sameConversation = (
  message: ChatMessageRecord,
  orderId: string,
  channel: ChatChannel,
  riderId: string | null,
): boolean =>
  message.orderId === orderId &&
  message.channel === channel &&
  (riderId === null || message.riderId === riderId);

/** Order chats in memory, with the same scoping rules as the chat tables. */
export class InMemoryChatRepository implements IChatRepository {
  readonly orders = new Map<string, ChatOrderFacts>();
  readonly messagesStored: ChatMessageRecord[] = [];
  private readonly reads = new Map<string, Date>();
  private sequence = 0;

  constructor(private readonly clock: Clock) {}

  addOrder(facts: ChatOrderFacts): void {
    this.orders.set(facts.orderId, facts);
  }

  updateOrder(orderId: string, change: Partial<ChatOrderFacts>): void {
    const current = this.orders.get(orderId);
    if (current) this.orders.set(orderId, { ...current, ...change });
  }

  facts(orderId: string): Promise<ChatOrderFacts | null> {
    return Promise.resolve(this.orders.get(orderId) ?? null);
  }

  messages(
    orderId: string,
    channel: ChatChannel,
    options: {
      readonly riderId: string | null;
      readonly after: Date | null;
      readonly limit: number;
    },
  ): Promise<ChatMessageRecord[]> {
    const rows = this.messagesStored.filter(
      (message) =>
        sameConversation(message, orderId, channel, options.riderId) &&
        (!options.after || message.createdAt.getTime() > options.after.getTime()),
    );
    return Promise.resolve(rows.slice(-options.limit));
  }

  latest(
    orderId: string,
    channel: ChatChannel,
    riderId: string | null,
  ): Promise<ChatMessageRecord | null> {
    const rows = this.messagesStored.filter((message) =>
      sameConversation(message, orderId, channel, riderId),
    );
    return Promise.resolve(rows.at(-1) ?? null);
  }

  append(message: NewChatMessage): Promise<ChatMessageRecord> {
    this.sequence += 1;
    const record: ChatMessageRecord = {
      ...message,
      id: `msg-${this.sequence}`,
      createdAt: this.clock.now(),
    };
    this.messagesStored.push(record);
    return Promise.resolve(record);
  }

  lastRead(orderId: string, channel: ChatChannel, userId: string): Promise<Date | null> {
    return Promise.resolve(this.reads.get(`${orderId}:${channel}:${userId}`) ?? null);
  }

  markRead(orderId: string, channel: ChatChannel, userId: string, at: Date): Promise<void> {
    const key = `${orderId}:${channel}:${userId}`;
    const current = this.reads.get(key);
    if (!current || current.getTime() < at.getTime()) this.reads.set(key, at);
    return Promise.resolve();
  }

  async unreadCount(
    orderId: string,
    channel: ChatChannel,
    userId: string,
    side: ChatSide,
    riderId: string | null,
  ): Promise<number> {
    const read = await this.lastRead(orderId, channel, userId);
    return this.messagesStored.filter(
      (message) =>
        sameConversation(message, orderId, channel, riderId) &&
        message.senderSide !== side &&
        (!read || message.createdAt.getTime() > read.getTime()),
    ).length;
  }

  async customerConversations(
    customerId: string,
    since: Date,
    limit: number,
  ): Promise<ChatConversationRecord[]> {
    const result: ChatConversationRecord[] = [];
    for (const facts of this.orders.values()) {
      if (facts.customerId !== customerId) continue;
      for (const channel of ["store", "rider"] as const) {
        const last = await this.latest(facts.orderId, channel, null);
        if (!last || last.createdAt.getTime() < since.getTime()) continue;
        result.push({
          orderId: facts.orderId,
          code: facts.code,
          channel,
          counterpartName:
            channel === "store" ? facts.merchantName : (facts.rider?.firstName ?? null),
          last,
          unread: await this.unreadCount(facts.orderId, channel, customerId, "customer", null),
          closedAt: facts.closedAt,
        });
      }
    }
    return result
      .sort((a, b) => b.last.createdAt.getTime() - a.last.createdAt.getTime())
      .slice(0, limit);
  }
}

/** Notifications collected instead of sent. */
export class RecordingMessageNotifier implements IMessageNotifier {
  readonly sent: NotificationMessage[] = [];
  failNext = false;

  notify(message: NotificationMessage): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error("push service down"));
    }
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** Phone numbers for private calls, by order. */
export class InMemoryCallDirectory implements ICallDirectory {
  readonly byOrder = new Map<string, CallNumbers>();

  numbers(orderId: string): Promise<CallNumbers> {
    return Promise.resolve(this.byOrder.get(orderId) ?? { customer: null, rider: null });
  }
}

/**
 * A private line that "connects" in memory. `mode` makes it behave like an unconfigured
 * provider or a provider error, so every outcome can be tested.
 */
export class FakeCallBridge implements ICallBridge {
  readonly calls: { orderId: string; from: string; to: string }[] = [];
  mode: "ok" | "unavailable" | "error" = "ok";

  connect(call: {
    readonly orderId: string;
    readonly from: string;
    readonly to: string;
  }): Promise<Result<{ readonly providerRef: string | null }, AppError>> {
    if (this.mode === "unavailable") {
      return Promise.resolve(err(new ServiceUnavailableError("Private calls aren't set up yet.")));
    }
    if (this.mode === "error") {
      return Promise.resolve(err(new AppError("INTERNAL", "Provider error")));
    }
    this.calls.push({ ...call });
    return Promise.resolve(ok({ providerRef: `fake-call-${this.calls.length}` }));
  }
}

/** call_requests in memory. */
export class InMemoryCallLog implements ICallLog {
  readonly records: CallRequestRecord[] = [];

  record(request: CallRequestRecord): Promise<void> {
    this.records.push(request);
    return Promise.resolve();
  }
}
