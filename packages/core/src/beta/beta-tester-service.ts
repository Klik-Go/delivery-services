import type { SessionUser } from "../auth/session-user";
import { normalizePhilippineMobile } from "../auth/phone";
import type { Clock } from "../ports/clock";
import type { ConsoleAccess } from "../ops/console-access";
import type { ISettingsRepository } from "../ops/ports";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type {
  BetaTesterRecord,
  IBetaListGate,
  IBetaListSwitch,
  IBetaTesterRepository,
  UnlistedCustomer,
} from "./ports";

/** The feature_flags row behind the "beta list only" switch. */
export const BETA_LIST_FLAG = "beta_list_only";

/** How many unlisted customers the page offers to add (newest first). */
export const UNLISTED_CUSTOMERS_SHOWN = 100;

/** Everything the Beta testers page shows. */
export interface BetaTesterOverview {
  /** On: only listed numbers may sign in with the test code. */
  readonly listOnly: boolean;
  readonly testers: readonly BetaTesterRecord[];
  readonly unlisted: readonly UnlistedCustomer[];
}

/**
 * The console's Beta testers page (owner request 2026-12-19). While SMS is off, the shared test
 * code signs customers in; admins keep a list of the numbers taking part in the beta and can
 * switch on "beta list only", so the test code works for those numbers alone. Removing a number
 * only takes it off the list: the customer's account and orders stay. Every change is audited,
 * with the last four digits of the number, never all of it.
 */
export class BetaTesterService {
  constructor(
    private readonly deps: {
      access: ConsoleAccess;
      testers: IBetaTesterRepository;
      settings: Pick<ISettingsRepository, "flag" | "updateFlag">;
      clock: Clock;
      /** Told after the switch changes, so the cached switch on this server updates at once. */
      onSwitchChanged?: () => void;
    },
  ) {}

  async overview(user: SessionUser | null): Promise<Result<BetaTesterOverview, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const [flag, testers, unlisted] = await Promise.all([
      this.deps.settings.flag(BETA_LIST_FLAG),
      this.deps.testers.listed(),
      this.deps.testers.unlistedCustomers(UNLISTED_CUSTOMERS_SHOWN),
    ]);
    return ok({ listOnly: flag?.enabled ?? false, testers, unlisted });
  }

  async add(
    user: SessionUser | null,
    input: { readonly phone: string; readonly note?: string | undefined },
  ): Promise<Result<BetaTesterRecord, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const phone = normalizePhilippineMobile(input.phone);
    if (!phone.ok) return phone;
    const note = input.note?.trim() ? input.note.trim() : null;
    const added = await this.deps.testers.add({
      phone: phone.value,
      note,
      addedBy: admin.value.id,
    });
    if (!added) return err(new ConflictError("This number is already on the beta list."));
    await this.deps.access.record(
      admin.value,
      "beta_tester.add",
      { type: "beta_testers", id: added.id },
      { phoneTail: phone.value.slice(-4) },
    );
    return ok(added);
  }

  async remove(user: SessionUser | null, id: string): Promise<Result<{ id: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const removed = await this.deps.testers.remove(id, admin.value.id, this.deps.clock.now());
    if (!removed) return err(new NotFoundError("Beta tester", id));
    await this.deps.access.record(
      admin.value,
      "beta_tester.remove",
      { type: "beta_testers", id },
      { phoneTail: removed.phone.slice(-4) },
    );
    return ok({ id });
  }

  /** Switches "beta list only" on or off. It cannot go on while the list is empty. */
  async setListOnly(
    user: SessionUser | null,
    enabled: boolean,
  ): Promise<Result<{ listOnly: boolean }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const flag = await this.deps.settings.flag(BETA_LIST_FLAG);
    if (!flag) return err(new NotFoundError("Setting", BETA_LIST_FLAG));
    if (enabled && (await this.deps.testers.listed()).length === 0) {
      return err(
        new ValidationError("Add at least one number before you switch this on.", [
          { path: "enabled", message: "Add at least one number first." },
        ]),
      );
    }
    if (flag.enabled !== enabled) {
      await this.deps.settings.updateFlag(
        BETA_LIST_FLAG,
        { enabled, rollout: flag.rollout },
        admin.value.id,
      );
      this.deps.onSwitchChanged?.();
      await this.deps.access.record(
        admin.value,
        "feature_flag.update",
        { type: "feature_flags", id: null },
        { key: BETA_LIST_FLAG, enabled, changes: "" },
      );
    }
    return ok({ listOnly: enabled });
  }
}

/**
 * The gate the test-code sign-in asks. With the switch off every number passes, as before;
 * with it on, only numbers on the beta list do.
 */
export class BetaListGate implements IBetaListGate {
  constructor(
    private readonly deps: {
      readonly listSwitch: IBetaListSwitch;
      readonly testers: Pick<IBetaTesterRepository, "isListed">;
    },
  ) {}

  async allows(phone: string): Promise<boolean> {
    if (!(await this.deps.listSwitch.isOn())) return true;
    return this.deps.testers.isListed(phone);
  }
}
