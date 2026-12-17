import { randomUUID } from "node:crypto";
import { MemoryLogger } from "@klikgo/core/testing";
import { getPrismaClient } from "@klikgo/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { SupabaseStaffAccountGateway } from "./supabase-staff-account-gateway";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (process.env.CI && !(URL && SERVICE && process.env.DATABASE_URL)) {
  throw new Error(
    "Supabase URL, service key and DATABASE_URL must be set in CI for auth adapter tests.",
  );
}
const describeAuth = describe.skipIf(!(URL && SERVICE && process.env.DATABASE_URL));

/** Staff accounts against the local Supabase Auth server. */
describeAuth("staff account gateway (local Supabase Auth)", () => {
  const admin = createClient(URL ?? "", SERVICE ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as SupabaseClient;
  const prisma = getPrismaClient();
  const gateway = new SupabaseStaffAccountGateway(admin, new MemoryLogger());
  const email = `staff-${randomUUID().slice(0, 8)}@gateway.klikgo.test`;
  const created: string[] = [];

  afterAll(async () => {
    for (const id of created) await admin.auth.admin.deleteUser(id);
  });

  it("invites, then issues a fresh password link for the same account", async () => {
    const invited = await gateway.createInvite(email);
    expect(invited.ok).toBe(true);
    if (!invited.ok) return;
    created.push(invited.value.userId);

    const link = await gateway.recoveryLink(email);

    expect(link.ok && link.value.tokenHash).toMatch(/^[0-9a-f]{20,}$/);
    expect(link.ok && link.value.tokenHash).not.toBe(invited.value.tokenHash);
  });

  it("removes the account's authenticator apps", async () => {
    const [userId] = created;
    if (!userId) throw new Error("account missing");
    await prisma.$executeRaw`
      insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
      values (gen_random_uuid(), ${userId}::uuid, 'phone', 'totp', 'verified', now(), now(), 'x')`;

    const removed = await gateway.removeTotp(userId);
    const none = await gateway.removeTotp(userId);

    expect(removed).toEqual({ ok: true, value: { removed: 1 } });
    expect(none).toEqual({ ok: true, value: { removed: 0 } });
  });
});
