import type { SupportMessageStatus, SupportSheetCopy, SupportTopic } from "@klikgo/types";
import type { ZoneScope } from "../ops/ports";

/** The facts about an order that a support message needs (whose it is, its zone). */
export interface SupportOrderFacts {
  readonly id: string;
  readonly code: string;
  readonly customerId: string;
  readonly zoneId: string;
}

/** One of the customer's recent orders, for the form's "Which order?" picker. */
export interface SupportOrderOption {
  readonly id: string;
  readonly code: string;
  /** The store's name, or null for a Pabili order. */
  readonly storeName: string | null;
  readonly placedAt: Date;
}

/** A saved support message, as the console reads it. */
export interface SupportMessageRecord {
  readonly id: string;
  /** The reference the customer sees ("SUP-7QK2MD"). */
  readonly code: string;
  readonly customerId: string;
  /** The customer's name on their profile, when they gave one. */
  readonly customerName: string | null;
  /** The customer's mobile number, for staff to call or text back (never sent to the Sheet). */
  readonly customerPhone: string | null;
  readonly orderId: string | null;
  readonly orderCode: string | null;
  readonly zoneId: string | null;
  readonly topic: SupportTopic;
  readonly body: string;
  readonly status: SupportMessageStatus;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
  readonly resolution: string | null;
  readonly sheetCopy: SupportSheetCopy;
}

/** What the service saves for a new message (the repository picks its reference code). */
export interface NewSupportMessage {
  readonly customerId: string;
  readonly orderId: string | null;
  readonly zoneId: string | null;
  readonly topic: SupportTopic;
  readonly body: string;
}

/** Support messages in the database. Only the server writes them. */
export interface ISupportMessageRepository {
  orderFacts(orderId: string): Promise<SupportOrderFacts | null>;
  /** The customer's newest orders, newest first. */
  recentOrders(customerId: string, limit: number): Promise<SupportOrderOption[]>;
  create(input: NewSupportMessage): Promise<SupportMessageRecord>;
  message(id: string): Promise<SupportMessageRecord | null>;
  /** The customer's own messages, newest first. */
  mine(customerId: string, limit: number): Promise<SupportMessageRecord[]>;
  /** The console inbox: open ones oldest first, resolved ones newest first. */
  inbox(
    scope: ZoneScope,
    status: SupportMessageStatus,
    limit: number,
  ): Promise<SupportMessageRecord[]>;
  /** Resolves an open message; false if it was already resolved (or is missing). */
  resolve(id: string, by: string, resolution: string, at: Date): Promise<boolean>;
  /** Records how the copy to the Google Sheet went. */
  setSheetCopy(id: string, copy: "copied" | "failed", at: Date): Promise<void>;
}

/**
 * One row in the owner's Google Sheet. Deliberately small: the reference, when, what about, the
 * order and the customer's first name, and the message itself. No phone number or address.
 */
export interface SupportSheetRow {
  readonly code: string;
  readonly receivedAt: Date;
  readonly topic: SupportTopic;
  readonly orderCode: string | null;
  readonly firstName: string | null;
  readonly body: string;
}

/** How a copy to the Sheet went: off (no Sheet set up), copied, or failed (with a short reason). */
export type SupportSheetResult =
  | { readonly status: "off" }
  | { readonly status: "copied" }
  | { readonly status: "failed"; readonly reason: string };

/** The owner's Google Sheet (or a stand-in that is switched off). */
export interface ISupportSheet {
  append(row: SupportSheetRow): Promise<SupportSheetResult>;
}
