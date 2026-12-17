import { isIP } from "node:net";
import type { ISignInAudit } from "@klikgo/core";
import type { PrismaClient } from "@klikgo/db";
import { currentClientIp } from "../logging/request-context";

/**
 * Sign-ins for the Activity logs screen. A completed sign-in is recorded once the second factor is
 * verified. A failed password is recorded only for an existing account, against that account,
 * with no actor and without storing the email that was typed (it may be someone else's).
 */
export class PrismaSignInAudit implements ISignInAudit {
  constructor(private readonly prisma: PrismaClient) {}

  async signedIn(userId: string): Promise<void> {
    await this.prisma.$executeRaw`
      insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, ip)
      select ${userId}::uuid,
             (select ur.role from public.user_roles ur where ur.user_id = ${userId}::uuid
               order by array_position(
                 array['admin', 'coordinator', 'merchant_owner', 'merchant_staff', 'rider', 'customer']::public.app_role[],
                 ur.role)
               limit 1),
             'auth.sign_in', 'profiles', ${userId}::uuid, ${clientIp()}::inet`;
  }

  async failed(email: string): Promise<void> {
    await this.prisma.$executeRaw`
      insert into public.audit_logs (actor_id, action, entity_type, entity_id, ip)
      select null, 'auth.failed', 'profiles', u.id, ${clientIp()}::inet
        from auth.users u
        join public.profiles p on p.id = u.id
       where lower(u.email) = lower(${email})
       limit 1`;
  }
}

function clientIp(): string | null {
  const ip = currentClientIp();
  return ip && isIP(ip) ? ip : null;
}
