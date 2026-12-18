import type { SupportMessageStatus } from "@klikgo/types";
import type { ZoneScope } from "../ops/ports";
import type {
  ISupportMessageRepository,
  ISupportSheet,
  NewSupportMessage,
  SupportMessageRecord,
  SupportOrderFacts,
  SupportOrderOption,
  SupportSheetResult,
  SupportSheetRow,
} from "../support/ports";

/** A customer the fake knows (name and number for the console). */
export interface SupportCustomer {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string | null;
}

/** Support messages in memory, with the same rules as the Prisma repository. */
export class InMemorySupportMessages implements ISupportMessageRepository {
  readonly store: SupportMessageRecord[] = [];
  readonly orders: (SupportOrderFacts & { storeName: string | null; placedAt: Date })[] = [];
  readonly customers: SupportCustomer[] = [];
  private seq = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  orderFacts(orderId: string): Promise<SupportOrderFacts | null> {
    const order = this.orders.find((candidate) => candidate.id === orderId);
    return Promise.resolve(
      order
        ? { id: order.id, code: order.code, customerId: order.customerId, zoneId: order.zoneId }
        : null,
    );
  }

  recentOrders(customerId: string, limit: number): Promise<SupportOrderOption[]> {
    return Promise.resolve(
      this.orders
        .filter((order) => order.customerId === customerId)
        .sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime())
        .slice(0, limit)
        .map((order) => ({
          id: order.id,
          code: order.code,
          storeName: order.storeName,
          placedAt: order.placedAt,
        })),
    );
  }

  create(input: NewSupportMessage): Promise<SupportMessageRecord> {
    this.seq += 1;
    const customer = this.customers.find((candidate) => candidate.id === input.customerId);
    const order = this.orders.find((candidate) => candidate.id === input.orderId);
    const record: SupportMessageRecord = {
      // A real uuid shape, so route tests can pass it through id validation.
      id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, "0")}`,
      code: `SUP-${String(this.seq).padStart(6, "0")}`,
      customerId: input.customerId,
      customerName: customer?.name ?? null,
      customerPhone: customer?.phone ?? null,
      orderId: input.orderId,
      orderCode: order?.code ?? null,
      zoneId: input.zoneId,
      topic: input.topic,
      body: input.body,
      status: "open",
      createdAt: this.now(),
      resolvedAt: null,
      resolution: null,
      sheetCopy: "off",
    };
    this.store.push(record);
    return Promise.resolve(record);
  }

  message(id: string): Promise<SupportMessageRecord | null> {
    return Promise.resolve(this.store.find((record) => record.id === id) ?? null);
  }

  mine(customerId: string, limit: number): Promise<SupportMessageRecord[]> {
    return Promise.resolve(
      this.store
        .filter((record) => record.customerId === customerId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit),
    );
  }

  inbox(
    scope: ZoneScope,
    status: SupportMessageStatus,
    limit: number,
  ): Promise<SupportMessageRecord[]> {
    const direction = status === "open" ? 1 : -1;
    return Promise.resolve(
      this.store
        .filter(
          (record) =>
            record.status === status &&
            (scope === "all" || (record.zoneId !== null && scope.includes(record.zoneId))),
        )
        .sort((a, b) => direction * (a.createdAt.getTime() - b.createdAt.getTime()))
        .slice(0, limit),
    );
  }

  resolve(id: string, _by: string, resolution: string, at: Date): Promise<boolean> {
    const index = this.store.findIndex((record) => record.id === id && record.status === "open");
    const current = this.store[index];
    if (!current) return Promise.resolve(false);
    this.store[index] = { ...current, status: "resolved", resolvedAt: at, resolution };
    return Promise.resolve(true);
  }

  setSheetCopy(id: string, copy: "copied" | "failed"): Promise<void> {
    const index = this.store.findIndex((record) => record.id === id);
    const current = this.store[index];
    if (current) this.store[index] = { ...current, sheetCopy: copy };
    return Promise.resolve();
  }
}

/** A Google Sheet stand-in: keeps the rows, and can be switched off or made to fail. */
export class FakeSupportSheet implements ISupportSheet {
  readonly rows: SupportSheetRow[] = [];

  constructor(public mode: "on" | "off" | "failing" = "on") {}

  append(row: SupportSheetRow): Promise<SupportSheetResult> {
    if (this.mode === "off") return Promise.resolve({ status: "off" });
    if (this.mode === "failing") return Promise.resolve({ status: "failed", reason: "HTTP 503" });
    this.rows.push(row);
    return Promise.resolve({ status: "copied" });
  }
}
