import type { ActivityEntry, IEntityActivity } from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";

/** A record's latest changes from the audit log, with who made them and the reason they gave. */
export class PrismaEntityActivity implements IEntityActivity {
  constructor(private readonly prisma: PrismaClient) {}

  async recent(entityType: string, entityId: string, limit: number): Promise<ActivityEntry[]> {
    const rows = await this.prisma.$queryRaw<
      { action: string; created_at: Date; actor_name: string | null; reason: string | null }[]
    >`
      select a.action, a.created_at, coalesce(p.full_name, p.email) as actor_name,
             a.meta ->> 'reason' as reason
        from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
       where a.entity_type = ${entityType} and a.entity_id = ${entityId}::uuid
       order by a.created_at desc, a.id desc
       limit ${limit}`;
    return rows.map((row) => ({
      action: row.action,
      at: row.created_at,
      actorName: row.actor_name,
      reason: row.reason,
    }));
  }
}
