import type { SessionUser } from "../auth/session-user";
import type { NotificationTemplate } from "../notifications/ports";
import { renderNotification } from "../notifications/templates";
import type { Clock } from "../ports/clock";
import { UnauthorizedError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type { IInboxRepository, InboxRecord } from "./ports";

/** Messages per page of the inbox. */
export const INBOX_PAGE = 30;

/** What a message is about, for the inbox filter. */
export type InboxKind = "order" | "account";

/** A message ready to show: words, where it opens, and whether it was read. */
export interface InboxEntry {
  readonly id: string;
  readonly kind: InboxKind;
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly orderId: string | null;
  readonly createdAt: Date;
  readonly read: boolean;
}

/** One page of the inbox and how many are still unread. */
export interface InboxPage {
  readonly entries: readonly InboxEntry[];
  readonly unread: number;
  /** Pass as `before` for the next page; null when this was the last. */
  readonly nextBefore: Date | null;
}

/** Order templates are about an order; the rest are about the account. */
export function inboxKindOf(template: NotificationTemplate): InboxKind {
  return template.startsWith("order_") ? "order" : "account";
}

function toEntry(record: InboxRecord): InboxEntry {
  const words = renderNotification(record.template, record.params);
  return {
    id: record.id,
    kind: inboxKindOf(record.template),
    title: words.title,
    body: words.body,
    url: words.url,
    orderId: record.orderId,
    createdAt: record.createdAt,
    read: record.readAt !== null,
  };
}

/**
 * The customer's notification inbox (docs/BUSINESS.md §9.1 notifications): the in-app copy of
 * every order update, newest first, with mark-as-read. Only the person's own messages are read
 * or changed; the words come from the same templates as push and SMS.
 */
export class InboxService {
  constructor(private readonly deps: { inbox: IInboxRepository; clock: Clock }) {}

  async page(user: SessionUser | null, before: Date | null): Promise<Result<InboxPage, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const [records, unread] = await Promise.all([
      this.deps.inbox.list(user.id, before, INBOX_PAGE + 1),
      this.deps.inbox.unreadCount(user.id),
    ]);
    const more = records.length > INBOX_PAGE;
    const shown = records.slice(0, INBOX_PAGE);
    const last = shown.at(-1);
    return ok({
      entries: shown.map(toEntry),
      unread,
      nextBefore: more && last ? last.createdAt : null,
    });
  }

  async unread(user: SessionUser | null): Promise<Result<number, AppError>> {
    if (!user) return err(new UnauthorizedError());
    return ok(await this.deps.inbox.unreadCount(user.id));
  }

  /** Marks some messages, or all of them, read. Someone else's ids are simply not matched. */
  async markRead(
    user: SessionUser | null,
    which: readonly string[] | "all",
  ): Promise<Result<{ readonly changed: number; readonly unread: number }, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const changed =
      which === "all" || which.length > 0
        ? await this.deps.inbox.markRead(user.id, which, this.deps.clock.now())
        : 0;
    return ok({ changed, unread: await this.deps.inbox.unreadCount(user.id) });
  }
}
