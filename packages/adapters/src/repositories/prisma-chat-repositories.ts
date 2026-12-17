import type {
  CallNumbers,
  CallRequestRecord,
  ChatConversationRecord,
  ChatMessageRecord,
  ChatOrderFacts,
  ICallDirectory,
  ICallLog,
  IChatRepository,
  NewChatMessage,
} from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import type { ChatChannel, ChatSide, OrderKind, OrderStatus, VehicleType } from "@klikgo/types";

interface MessageRow {
  id: string;
  order_id: string;
  channel: ChatChannel;
  rider_id: string | null;
  sender_id: string | null;
  sender_side: ChatSide;
  body: string;
  created_at: Date;
}

const toRecord = (row: MessageRow): ChatMessageRecord => ({
  id: row.id,
  orderId: row.order_id,
  channel: row.channel,
  riderId: row.rider_id,
  senderId: row.sender_id,
  senderSide: row.sender_side,
  body: row.body,
  createdAt: row.created_at,
});

const firstName = (fullName: string | null): string | null =>
  fullName?.trim().split(/\s+/)[0] || null;

/**
 * Order chats in the chat_messages and chat_reads tables. The server connects past RLS, so
 * every read is scoped by order, channel and (for a rider) the rider's own conversation here.
 */
export class PrismaChatRepository implements IChatRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async facts(orderId: string): Promise<ChatOrderFacts | null> {
    const [row] = await this.prisma.$queryRaw<
      {
        id: string;
        code: string;
        kind: OrderKind;
        status: OrderStatus;
        customer_id: string;
        merchant_id: string | null;
        merchant_name: string | null;
        zone_id: string;
        item_count: number;
        rider_id: string | null;
        rider_user_id: string | null;
        rider_name: string | null;
        vehicle_type: VehicleType | null;
        plate_no: string | null;
        closed_at: Date | null;
      }[]
    >`
      select o.id, o.code, o.kind::text as kind, o.status::text as status, o.customer_id,
             o.merchant_id, m.name as merchant_name, o.zone_id,
             case when o.kind = 'pabili'
                  then (select count(*) from public.pabili_items i where i.order_id = o.id)
                  else (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id)
             end::int as item_count,
             o.rider_id, r.user_id as rider_user_id, p.full_name as rider_name,
             r.vehicle_type::text as vehicle_type, r.plate_no,
             coalesce(o.delivered_at, o.cancelled_at, o.rejected_at, o.failed_at) as closed_at
        from public.orders o
        left join public.merchants m on m.id = o.merchant_id
        left join public.riders r on r.id = o.rider_id
        left join public.profiles p on p.id = r.user_id
       where o.id = ${orderId}::uuid`;
    if (!row) return null;
    return {
      orderId: row.id,
      code: row.code,
      kind: row.kind,
      status: row.status,
      customerId: row.customer_id,
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
      zoneId: row.zone_id,
      itemCount: row.item_count,
      rider:
        row.rider_id && row.rider_user_id
          ? {
              id: row.rider_id,
              userId: row.rider_user_id,
              firstName: firstName(row.rider_name),
              vehicleType: row.vehicle_type,
              plateNo: row.plate_no,
            }
          : null,
      closedAt: row.closed_at,
    };
  }

  async messages(
    orderId: string,
    channel: ChatChannel,
    options: {
      readonly riderId: string | null;
      readonly after: Date | null;
      readonly limit: number;
    },
  ): Promise<ChatMessageRecord[]> {
    const rows = await this.prisma.chat_messages.findMany({
      where: {
        order_id: orderId,
        channel,
        ...(options.riderId ? { rider_id: options.riderId } : {}),
        ...(options.after ? { created_at: { gt: options.after } } : {}),
      },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: options.limit,
    });
    return rows.reverse().map(toRecord);
  }

  async latest(
    orderId: string,
    channel: ChatChannel,
    riderId: string | null,
  ): Promise<ChatMessageRecord | null> {
    const row = await this.prisma.chat_messages.findFirst({
      where: { order_id: orderId, channel, ...(riderId ? { rider_id: riderId } : {}) },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
    });
    return row ? toRecord(row) : null;
  }

  async append(message: NewChatMessage): Promise<ChatMessageRecord> {
    const row = await this.prisma.chat_messages.create({
      data: {
        order_id: message.orderId,
        channel: message.channel,
        rider_id: message.riderId,
        sender_id: message.senderId,
        sender_side: message.senderSide,
        body: message.body,
      },
    });
    return toRecord(row);
  }

  async lastRead(orderId: string, channel: ChatChannel, userId: string): Promise<Date | null> {
    const row = await this.prisma.chat_reads.findUnique({
      where: { order_id_channel_user_id: { order_id: orderId, channel, user_id: userId } },
      select: { last_read_at: true },
    });
    return row?.last_read_at ?? null;
  }

  async markRead(orderId: string, channel: ChatChannel, userId: string, at: Date): Promise<void> {
    // Never moves a read mark backwards (two tabs, or a slow request arriving late).
    await this.prisma.$executeRaw`
      insert into public.chat_reads (order_id, channel, user_id, last_read_at)
      values (${orderId}::uuid, ${channel}::public.chat_channel, ${userId}::uuid, ${at})
      on conflict (order_id, channel, user_id)
      do update set last_read_at = greatest(public.chat_reads.last_read_at, excluded.last_read_at)`;
  }

  async unreadCount(
    orderId: string,
    channel: ChatChannel,
    userId: string,
    side: ChatSide,
    riderId: string | null,
  ): Promise<number> {
    const read = await this.lastRead(orderId, channel, userId);
    return this.prisma.chat_messages.count({
      where: {
        order_id: orderId,
        channel,
        sender_side: { not: side },
        ...(riderId ? { rider_id: riderId } : {}),
        ...(read ? { created_at: { gt: read } } : {}),
      },
    });
  }

  async customerConversations(
    customerId: string,
    since: Date,
    limit: number,
  ): Promise<ChatConversationRecord[]> {
    const rows = await this.prisma.$queryRaw<
      (MessageRow & {
        code: string;
        counterpart_name: string | null;
        unread: number;
        closed_at: Date | null;
      })[]
    >`
      with latest as (
        select distinct on (m.order_id, m.channel)
               m.id, m.order_id, m.channel, m.rider_id, m.sender_id, m.sender_side, m.body, m.created_at
          from public.chat_messages m
          join public.orders o on o.id = m.order_id
         where o.customer_id = ${customerId}::uuid
         order by m.order_id, m.channel, m.created_at desc, m.id desc
      )
      select l.id, l.order_id, l.channel::text as channel, l.rider_id, l.sender_id,
             l.sender_side::text as sender_side, l.body, l.created_at, o.code,
             case when l.channel = 'store' then mer.name else p.full_name end as counterpart_name,
             coalesce(o.delivered_at, o.cancelled_at, o.rejected_at, o.failed_at) as closed_at,
             (select count(*) from public.chat_messages u
               where u.order_id = l.order_id and u.channel = l.channel
                 and u.sender_side <> 'customer'
                 and (r.last_read_at is null or u.created_at > r.last_read_at))::int as unread
        from latest l
        join public.orders o on o.id = l.order_id
        left join public.merchants mer on mer.id = o.merchant_id
        left join public.riders rd on rd.id = o.rider_id
        left join public.profiles p on p.id = rd.user_id
        left join public.chat_reads r
               on r.order_id = l.order_id and r.channel = l.channel and r.user_id = ${customerId}::uuid
       where l.created_at >= ${since}
       order by l.created_at desc, l.id desc
       limit ${limit}`;
    return rows.map((row) => ({
      orderId: row.order_id,
      code: row.code,
      channel: row.channel,
      counterpartName:
        row.channel === "store" ? row.counterpart_name : firstName(row.counterpart_name),
      last: toRecord(row),
      unread: row.unread,
      closedAt: row.closed_at,
    }));
  }
}

/**
 * The two numbers a private call joins: the delivery contact on the order (falling back to the
 * customer's account phone) and the rider's account phone. Read only to hand to the provider.
 */
export class PrismaCallDirectory implements ICallDirectory {
  constructor(private readonly prisma: PrismaClient) {}

  async numbers(orderId: string): Promise<CallNumbers> {
    const [row] = await this.prisma.$queryRaw<{ customer: string | null; rider: string | null }[]>`
      select coalesce(nullif(o.address_snapshot ->> 'contact_phone', ''), cp.phone) as customer,
             rp.phone as rider
        from public.orders o
        join public.profiles cp on cp.id = o.customer_id
        left join public.riders r on r.id = o.rider_id
        left join public.profiles rp on rp.id = r.user_id
       where o.id = ${orderId}::uuid`;
    return { customer: row?.customer ?? null, rider: row?.rider ?? null };
  }
}

/** call_requests: that a call was asked for, never the numbers. */
export class PrismaCallLog implements ICallLog {
  constructor(private readonly prisma: PrismaClient) {}

  async record(request: CallRequestRecord): Promise<void> {
    await this.prisma.call_requests.create({
      data: {
        order_id: request.orderId,
        caller_id: request.callerId,
        caller_side: request.callerSide,
        callee_side: request.calleeSide,
        status: request.status,
        provider_ref: request.providerRef,
      },
    });
  }
}
