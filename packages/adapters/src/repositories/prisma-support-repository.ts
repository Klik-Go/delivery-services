import { randomInt } from "node:crypto";
import type {
  ISupportMessageRepository,
  NewSupportMessage,
  SupportMessageRecord,
  SupportOrderFacts,
  SupportOrderOption,
  ZoneScope,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { SupportMessageStatus, SupportSheetCopy, SupportTopic } from "@klikgo/types";

/** Letters and digits that are hard to mix up when read aloud or typed (no 0/O, 1/I/L). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const supportCode = (): string =>
  `SUP-${Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)] ?? "A").join("")}`;
/** A reference clash is about one in a billion; a few tries is plenty. */
const CODE_ATTEMPTS = 5;

interface MessageRow {
  id: string;
  code: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  order_id: string | null;
  order_code: string | null;
  zone_id: string | null;
  topic: SupportTopic;
  body: string;
  status: SupportMessageStatus;
  created_at: Date;
  resolved_at: Date | null;
  resolution: string | null;
  sheet_copy: SupportSheetCopy;
}

const messageSelect = Prisma.sql`
  select m.id, m.code, m.customer_id, p.full_name as customer_name, p.phone as customer_phone,
         m.order_id, o.code as order_code, m.zone_id, m.topic::text as topic, m.body,
         m.status::text as status, m.created_at, m.resolved_at, m.resolution,
         m.sheet_copy::text as sheet_copy
    from public.support_messages m
    join public.profiles p on p.id = m.customer_id
    left join public.orders o on o.id = m.order_id`;

function toRecord(row: MessageRow): SupportMessageRecord {
  return {
    id: row.id,
    code: row.code,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    orderId: row.order_id,
    orderCode: row.order_code,
    zoneId: row.zone_id,
    topic: row.topic,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    resolution: row.resolution,
    sheetCopy: row.sheet_copy,
  };
}

function isCodeClash(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return text.includes("support_messages_code_key");
}

/** Support messages from the in-app Get help form (Phase 14.5). Only the server writes them. */
export class PrismaSupportRepository implements ISupportMessageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async orderFacts(orderId: string): Promise<SupportOrderFacts | null> {
    const [row] = await this.prisma.$queryRaw<
      { id: string; code: string; customer_id: string; zone_id: string }[]
    >`select id, code, customer_id, zone_id from public.orders where id = ${orderId}::uuid`;
    return row
      ? { id: row.id, code: row.code, customerId: row.customer_id, zoneId: row.zone_id }
      : null;
  }

  async recentOrders(customerId: string, limit: number): Promise<SupportOrderOption[]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; code: string; store_name: string | null; created_at: Date }[]
    >`
      select o.id, o.code, mc.name as store_name, o.created_at
        from public.orders o
        left join public.merchants mc on mc.id = o.merchant_id
       where o.customer_id = ${customerId}::uuid
       order by o.created_at desc
       limit ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      storeName: row.store_name,
      placedAt: row.created_at,
    }));
  }

  async create(input: NewSupportMessage): Promise<SupportMessageRecord> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const [row] = await this.prisma.$queryRaw<{ id: string }[]>`
          insert into public.support_messages (code, customer_id, order_id, zone_id, topic, body)
          values (${supportCode()}, ${input.customerId}::uuid, ${input.orderId}::uuid,
                  ${input.zoneId}::uuid, ${input.topic}::public.support_topic, ${input.body})
          returning id`;
        const saved = row ? await this.message(row.id) : null;
        if (!saved) throw new Error("The support message was not saved.");
        return saved;
      } catch (error: unknown) {
        if (attempt < CODE_ATTEMPTS && isCodeClash(error)) continue;
        throw error;
      }
    }
  }

  async message(id: string): Promise<SupportMessageRecord | null> {
    const [row] = await this.prisma.$queryRaw<
      MessageRow[]
    >`${messageSelect} where m.id = ${id}::uuid`;
    return row ? toRecord(row) : null;
  }

  async mine(customerId: string, limit: number): Promise<SupportMessageRecord[]> {
    const rows = await this.prisma.$queryRaw<MessageRow[]>`
      ${messageSelect}
      where m.customer_id = ${customerId}::uuid
      order by m.created_at desc
      limit ${limit}`;
    return rows.map(toRecord);
  }

  async inbox(
    scope: ZoneScope,
    status: SupportMessageStatus,
    limit: number,
  ): Promise<SupportMessageRecord[]> {
    const zones = scope === "all" ? null : [...scope];
    const rows = await this.prisma.$queryRaw<MessageRow[]>`
      ${messageSelect}
      where m.status = ${status}::public.support_message_status
        and (${zones}::uuid[] is null or m.zone_id = any(${zones}::uuid[]))
      order by m.created_at ${status === "open" ? Prisma.sql`asc` : Prisma.sql`desc`}
      limit ${limit}`;
    return rows.map(toRecord);
  }

  async resolve(id: string, by: string, resolution: string, at: Date): Promise<boolean> {
    const changed = await this.prisma.$executeRaw`
      update public.support_messages
         set status = 'resolved', resolved_at = ${at}, resolved_by = ${by}::uuid,
             resolution = ${resolution}
       where id = ${id}::uuid and status = 'open'`;
    return changed > 0;
  }

  async setSheetCopy(id: string, copy: "copied" | "failed", at: Date): Promise<void> {
    await this.prisma.$executeRaw`
      update public.support_messages
         set sheet_copy = ${copy}::public.support_sheet_copy,
             sheet_copied_at = ${copy === "copied" ? at : null}
       where id = ${id}::uuid`;
  }
}
