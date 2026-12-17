import type {
  CallRequestStatus,
  ChatChannel,
  ChatSide,
  OrderKind,
  OrderStatus,
  VehicleType,
} from "@klikgo/types";
import type { NotificationMessage } from "../notifications/ports";
import type { AppError } from "../shared/errors";
import type { Result } from "../shared/result";

/** What the chat rules need to know about an order. */
export interface ChatOrderFacts {
  readonly orderId: string;
  readonly code: string;
  readonly kind: OrderKind;
  readonly status: OrderStatus;
  readonly customerId: string;
  /** The store; null for a Pabili order (no store chat). */
  readonly merchantId: string | null;
  readonly merchantName: string | null;
  readonly zoneId: string;
  readonly itemCount: number;
  /** The rider holding the job now, if any. */
  readonly rider: {
    readonly id: string;
    readonly userId: string;
    readonly firstName: string | null;
    readonly vehicleType: VehicleType | null;
    readonly plateNo: string | null;
  } | null;
  /** When the order ended (delivered, cancelled, rejected or failed); null while it is open. */
  readonly closedAt: Date | null;
}

/** One stored chat message. */
export interface ChatMessageRecord {
  readonly id: string;
  readonly orderId: string;
  readonly channel: ChatChannel;
  /** The rider of a rider-channel conversation; null on the store channel. */
  readonly riderId: string | null;
  readonly senderId: string | null;
  readonly senderSide: ChatSide;
  readonly body: string;
  readonly createdAt: Date;
}

/** A message to store (the database sets the id and time). */
export interface NewChatMessage {
  readonly orderId: string;
  readonly channel: ChatChannel;
  readonly riderId: string | null;
  readonly senderId: string;
  readonly senderSide: ChatSide;
  readonly body: string;
}

/** One conversation in a customer's chat list. */
export interface ChatConversationRecord {
  readonly orderId: string;
  readonly code: string;
  readonly channel: ChatChannel;
  /** The store's name (store chats) or the rider's first name (rider chats). */
  readonly counterpartName: string | null;
  readonly last: ChatMessageRecord;
  /** Messages from the other side newer than the customer's last read. */
  readonly unread: number;
  readonly closedAt: Date | null;
}

/** The chat tables. Every read is scoped by the caller (the service decides who may ask). */
export interface IChatRepository {
  facts(orderId: string): Promise<ChatOrderFacts | null>;
  /**
   * Oldest first. `riderId` limits a rider-channel read to one rider's conversation (what a
   * rider may see); null reads the whole channel (what the customer sees).
   */
  messages(
    orderId: string,
    channel: ChatChannel,
    options: {
      readonly riderId: string | null;
      readonly after: Date | null;
      readonly limit: number;
    },
  ): Promise<ChatMessageRecord[]>;
  /** The newest message in the conversation, if any. */
  latest(
    orderId: string,
    channel: ChatChannel,
    riderId: string | null,
  ): Promise<ChatMessageRecord | null>;
  append(message: NewChatMessage): Promise<ChatMessageRecord>;
  lastRead(orderId: string, channel: ChatChannel, userId: string): Promise<Date | null>;
  markRead(orderId: string, channel: ChatChannel, userId: string, at: Date): Promise<void>;
  /**
   * Messages not sent by `side` and newer than `userId`'s last read, in the conversation
   * (limited to one rider's conversation when `riderId` is given).
   */
  unreadCount(
    orderId: string,
    channel: ChatChannel,
    userId: string,
    side: ChatSide,
    riderId: string | null,
  ): Promise<number>;
  /** The customer's conversations with messages since `since`, newest first. */
  customerConversations(
    customerId: string,
    since: Date,
    limit: number,
  ): Promise<ChatConversationRecord[]>;
}

// ---------------------------------------------------------------------------
// Private calls
// ---------------------------------------------------------------------------

/** The two numbers a private call joins. Never shown to either person, never logged. */
export interface CallNumbers {
  readonly customer: string | null;
  readonly rider: string | null;
}

/** Looks up the numbers for an order's private call. */
export interface ICallDirectory {
  numbers(orderId: string): Promise<CallNumbers>;
}

/**
 * A calling provider's private line: it rings the caller, then connects them to the other
 * person, and each sees only the Klik Go number.
 */
export interface ICallBridge {
  connect(call: {
    readonly orderId: string;
    readonly from: string;
    readonly to: string;
  }): Promise<Result<{ readonly providerRef: string | null }, AppError>>;
}

/** A call someone asked for (the call_requests table). */
export interface CallRequestRecord {
  readonly orderId: string;
  readonly callerId: string;
  readonly callerSide: Extract<ChatSide, "customer" | "rider">;
  readonly calleeSide: Extract<ChatSide, "customer" | "rider">;
  readonly status: CallRequestStatus;
  readonly providerRef: string | null;
}

export interface ICallLog {
  record(request: CallRequestRecord): Promise<void>;
}

/** Sends one notification (NotificationService.notify). */
export interface IMessageNotifier {
  notify(message: NotificationMessage): Promise<void>;
}
