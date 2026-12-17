import type {
  ChatList,
  ChatListEntry,
  ChatMessageView,
  ChatThreadView,
  OrderChatsSummary,
} from "@klikgo/core";

/** Dates arrive over JSON as ISO strings. */
type Wired<T> = {
  readonly [K in keyof T]: T[K] extends Date
    ? string
    : T[K] extends Date | null
      ? string | null
      : T[K];
};

export type ChatMessageJson = Wired<ChatMessageView>;
export type ChatListEntryJson = Wired<ChatListEntry>;
export interface ChatListJson extends Omit<ChatList, "entries"> {
  readonly entries: readonly ChatListEntryJson[];
}
export interface ChatThreadJson extends Omit<Wired<ChatThreadView>, "messages"> {
  readonly messages: readonly ChatMessageJson[];
}
export type OrderChatsJson = OrderChatsSummary;

/** Two letters for an avatar: the first letters of the first two words. */
export function initials(name: string | null, fallback: string): string {
  const words = (name ?? fallback).trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

/** The chat screen for a role: customers under /orders, the store under /merchant, riders under /rider. */
export function chatHref(
  surface: "customer" | "merchant" | "rider",
  orderId: string,
  channel: "store" | "rider",
): string {
  if (surface === "merchant") return `/merchant/orders/${orderId}/chat`;
  if (surface === "rider") return `/rider/jobs/${orderId}/chat`;
  return `/orders/${orderId}/chat/${channel}`;
}
