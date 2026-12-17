import {
  AppError,
  ConflictError,
  err,
  ok,
  type IStaffAccountGateway,
  type Logger,
  type Result,
} from "@klikgo/core";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Creates invited staff accounts with the service-role client (server only). Uses generateLink
 * so Klik Go controls the invite link (verified server-side at /auth/confirm) instead of a
 * Supabase-hosted redirect, and works before an email provider is configured.
 */
export class SupabaseStaffAccountGateway implements IStaffAccountGateway {
  constructor(
    private readonly admin: SupabaseClient,
    private readonly logger: Logger,
  ) {}

  /** Creates the account and returns its id and the one-time token hash. */
  async createInvite(
    email: string,
  ): Promise<Result<{ userId: string; tokenHash: string }, AppError>> {
    const { data, error } = await this.admin.auth.admin.generateLink({ type: "invite", email });
    if (error) {
      if (error.code === "email_exists" || /already been registered/i.test(error.message)) {
        return err(new ConflictError("This email already has a Klik Go account."));
      }
      this.logger.error("supabase.invite_failed", { status: error.status, code: error.code });
      return err(new AppError("INTERNAL", "Could not create the invitation."));
    }
    return ok({ userId: data.user.id, tokenHash: data.properties.hashed_token });
  }

  /**
   * A one-time "choose your password" token for an existing account (an invite sent again).
   * Generating it makes earlier links for the account stop working.
   */
  async passwordLink(email: string): Promise<Result<{ tokenHash: string }, AppError>> {
    const { data, error } = await this.admin.auth.admin.generateLink({ type: "recovery", email });
    if (error) {
      this.logger.error("supabase.password_link_failed", {
        status: error.status,
        code: error.code,
      });
      return err(new AppError("INTERNAL", "Could not create a new invite link."));
    }
    return ok({ tokenHash: data.properties.hashed_token });
  }

  /** Removes every authenticator app on the account, so the person sets one up again. */
  async removeTotp(userId: string): Promise<Result<{ removed: number }, AppError>> {
    const listed = await this.admin.auth.admin.mfa.listFactors({ userId });
    if (listed.error) {
      this.logger.error("supabase.mfa_list_failed", { status: listed.error.status, userId });
      return err(new AppError("INTERNAL", "Could not reset two-step sign-in."));
    }
    let removed = 0;
    for (const factor of listed.data.factors) {
      if (factor.factor_type !== "totp") continue;
      const deleted = await this.admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
      if (deleted.error) {
        this.logger.error("supabase.mfa_delete_failed", { status: deleted.error.status, userId });
        return err(new AppError("INTERNAL", "Could not reset two-step sign-in."));
      }
      removed += 1;
    }
    return ok({ removed });
  }
}
