import type { AuthorizationService } from "../auth/authorization-service";
import { authorize } from "../auth/authorize";
import type { SessionUser } from "../auth/session-user";
import type { AppError } from "../shared/errors";
import { ok, type Result } from "../shared/result";
import type { IStoreSummaryRepository, PickerStore } from "./ports";

/** A store in the picker, with what this person is there. */
export interface MyStore extends PickerStore {
  /** Owners see money and settings; staff work the store. */
  readonly role: "owner" | "staff";
}

/** The picker's rows and how many orders wait across all of them. */
export interface MyStores {
  readonly stores: readonly MyStore[];
  readonly totalWaiting: number;
}

/**
 * The stores a merchant owner or staff member works for, so they can move between them and see
 * where orders are waiting (an unconfirmed order is auto-cancelled after the confirm window,
 * docs/BUSINESS.md §5.4). Stores with waiting orders come first, then by name.
 */
export class MyStoresService {
  constructor(
    private readonly deps: { summaries: IStoreSummaryRepository; authz: AuthorizationService },
  ) {}

  /** Every store of the signed-in person (owner or staff). */
  async list(user: SessionUser | null): Promise<Result<MyStores, AppError>> {
    const allowed = authorize(this.deps.authz, user, { type: "surface.open", surface: "merchant" });
    if (!allowed.ok) return allowed;
    const ids = this.deps.authz.merchantIdsOf(allowed.value);
    const owned = new Set(
      allowed.value.roles
        .filter((grant) => grant.role === "merchant_owner")
        .map((grant) => grant.merchantId),
    );
    const rows = await this.deps.summaries.summaries(ids);
    const stores = rows
      .map((row): MyStore => ({ ...row, role: owned.has(row.merchantId) ? "owner" : "staff" }))
      .sort(
        (a, b) =>
          Number(b.waitingCount > 0) - Number(a.waitingCount > 0) || a.name.localeCompare(b.name),
      );
    return ok({ stores, totalWaiting: stores.reduce((sum, s) => sum + s.waitingCount, 0) });
  }
}
