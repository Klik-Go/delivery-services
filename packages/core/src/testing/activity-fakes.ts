import type {
  IInboxRepository,
  IStatementRenderer,
  ITransactionRepository,
  InboxRecord,
  MonthlyStatement,
  TransactionRecord,
} from "../activity/ports";

/** In-app messages in memory, scoped by user like the real table. */
export class InMemoryInbox implements IInboxRepository {
  readonly rows: { userId: string; record: InboxRecord }[] = [];

  add(userId: string, record: InboxRecord): void {
    this.rows.push({ userId, record });
  }

  list(userId: string, before: Date | null, limit: number): Promise<InboxRecord[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.userId === userId)
        .map((row) => row.record)
        .filter((record) => !before || record.createdAt.getTime() < before.getTime())
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit),
    );
  }

  unreadCount(userId: string): Promise<number> {
    return Promise.resolve(
      this.rows.filter((row) => row.userId === userId && row.record.readAt === null).length,
    );
  }

  markRead(userId: string, ids: readonly string[] | "all", at: Date): Promise<number> {
    let changed = 0;
    for (const row of this.rows) {
      if (row.userId !== userId || row.record.readAt !== null) continue;
      if (ids !== "all" && !ids.includes(row.record.id)) continue;
      row.record = { ...row.record, readAt: at };
      changed += 1;
    }
    return Promise.resolve(changed);
  }
}

/** Money movements in memory, scoped by customer. */
export class InMemoryTransactions implements ITransactionRepository {
  readonly rows: { customerId: string; record: TransactionRecord }[] = [];

  add(customerId: string, record: TransactionRecord): void {
    this.rows.push({ customerId, record });
  }

  since(customerId: string, since: Date): Promise<TransactionRecord[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.customerId === customerId && row.record.at >= since)
        .map((row) => row.record),
    );
  }
}

/** Keeps every statement it is asked to render and returns its JSON as the file. */
export class RecordingStatementRenderer implements IStatementRenderer {
  readonly contentType = "application/pdf";
  readonly rendered: MonthlyStatement[] = [];

  render(statement: MonthlyStatement): Promise<Uint8Array> {
    this.rendered.push(statement);
    return Promise.resolve(new TextEncoder().encode(JSON.stringify(statement)));
  }
}
