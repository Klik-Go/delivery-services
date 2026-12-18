import {
  CONSOLE_LOG_TABS,
  CONSOLE_MODULES,
  CONSOLE_USER_TABS,
  MODULE_ROLE_NAMES,
  modulePermissions,
  type ConsoleLogTab,
  type ConsoleUserTab,
} from "@klikgo/types";
import type {
  ConsoleLogFilter,
  ConsoleLogRow,
  ConsoleLogStats,
  IConsoleLogsQuery,
  LogActionSets,
} from "../console/logs";
import type { PageWindow } from "../console/records";
import type {
  BuiltInRole,
  CustomRoleFields,
  CustomRolePatch,
  CustomRoleRecord,
  IConsoleRolesQuery,
} from "../console/roles";
import type {
  ConsoleUserFilter,
  ConsoleUserRecord,
  ConsoleUserRow,
  ConsoleUserStats,
  IConsoleUsersQuery,
} from "../console/users";

const page = <T>(rows: readonly T[], window: PageWindow): T[] =>
  rows.slice(window.offset, window.offset + window.limit);

/** Console roles in memory (names unique, ignoring case); empty until a test adds some. */
export class FakeConsoleRoles implements IConsoleRolesQuery {
  readonly roles: CustomRoleRecord[] = [];
  holders: Record<BuiltInRole, number> = {
    admin: 0,
    coordinator: 0,
    merchant_owner: 0,
    merchant_staff: 0,
    rider: 0,
  };
  consoleUserCount = 0;
  latest: { at: Date; by: string | null } | null = null;

  constructor(private readonly now: () => Date) {}

  customRoles(): Promise<CustomRoleRecord[]> {
    return Promise.resolve([...this.roles]);
  }

  role(roleId: string): Promise<CustomRoleRecord | null> {
    return Promise.resolve(this.roles.find((role) => role.id === roleId) ?? null);
  }

  builtInHolders(): Promise<Record<BuiltInRole, number>> {
    return Promise.resolve({ ...this.holders });
  }

  consoleUsers(): Promise<number> {
    return Promise.resolve(this.consoleUserCount);
  }

  lastChange(): Promise<{ at: Date; by: string | null } | null> {
    return Promise.resolve(this.latest);
  }

  create(fields: CustomRoleFields, _createdBy: string): Promise<string | null> {
    if (this.taken(fields.name, null)) return Promise.resolve(null);
    const id = `role-${String(this.roles.length + 1)}`;
    this.roles.push({
      id,
      module: null,
      ...fields,
      users: 0,
      archivedAt: null,
      updatedAt: this.now(),
    });
    return Promise.resolve(id);
  }

  /** Adds each module's ready-made role (ids "module-riders"…), as the Phase 14.7 migration does. */
  seedModuleRoles(): this {
    for (const module of CONSOLE_MODULES) {
      this.roles.push({
        id: `module-${module}`,
        module,
        name: MODULE_ROLE_NAMES[module],
        description: null,
        baseRole: "admin",
        permissions: modulePermissions(module),
        users: 0,
        archivedAt: null,
        updatedAt: this.now(),
      });
    }
    return this;
  }

  update(roleId: string, patch: CustomRolePatch): Promise<"ok" | "missing" | "name_taken"> {
    const index = this.roles.findIndex((role) => role.id === roleId);
    const role = this.roles[index];
    if (!role) return Promise.resolve("missing");
    if (patch.name !== undefined && this.taken(patch.name, roleId))
      return Promise.resolve("name_taken");
    this.roles[index] = {
      ...role,
      ...(patch.name === undefined ? {} : { name: patch.name }),
      ...(patch.description === undefined ? {} : { description: patch.description }),
      ...(patch.permissions === undefined ? {} : { permissions: patch.permissions }),
      updatedAt: this.now(),
    };
    return Promise.resolve("ok");
  }

  setArchived(roleId: string, archived: boolean): Promise<boolean> {
    const index = this.roles.findIndex((role) => role.id === roleId);
    const role = this.roles[index];
    if (!role) return Promise.resolve(false);
    this.roles[index] = { ...role, archivedAt: archived ? this.now() : null };
    return Promise.resolve(true);
  }

  private taken(name: string, except: string | null): boolean {
    const wanted = name.trim().toLowerCase();
    return this.roles.some(
      (role) => role.id !== except && role.name.trim().toLowerCase() === wanted,
    );
  }
}

/** One person in the fake: the row the list shows and the grants' scopes. */
export interface FakePerson {
  row: ConsoleUserRow;
  record: ConsoleUserRecord;
}

/** People who can sign in to staff tools, in memory. */
export class FakeConsoleUsers implements IConsoleUsersQuery {
  readonly people: FakePerson[] = [];

  rows(filter: ConsoleUserFilter, window: PageWindow): Promise<ConsoleUserRow[]> {
    return Promise.resolve(
      page(
        this.matching(filter).filter((p) => inTab(p, filter.tab)),
        window,
      ).map((p) => p.row),
    );
  }

  counts(filter: Omit<ConsoleUserFilter, "tab">): Promise<Record<ConsoleUserTab, number>> {
    const matching = this.matching({ ...filter, tab: "all" });
    return Promise.resolve(
      Object.fromEntries(
        CONSOLE_USER_TABS.map((tab) => [tab, matching.filter((p) => inTab(p, tab)).length]),
      ) as Record<ConsoleUserTab, number>,
    );
  }

  stats(weekAgo: Date): Promise<ConsoleUserStats> {
    const active = this.people.filter((p) => p.row.status === "active");
    const has = (p: FakePerson, ...roles: string[]): boolean =>
      p.row.grants.some((g) => roles.includes(g.role));
    const admins = active.filter((p) => has(p, "admin", "coordinator"));
    const staff = active.filter((p) =>
      has(p, "admin", "coordinator", "merchant_owner", "merchant_staff"),
    );
    const invited = this.people.filter((p) => p.row.status === "invited");
    return Promise.resolve({
      admins: admins.length,
      fullAdmins: active.filter((p) =>
        p.row.grants.some((g) => g.role === "admin" && !g.consoleRoleId),
      ).length,
      merchantStaff: active.filter((p) => has(p, "merchant_owner", "merchant_staff")).length,
      stores: new Set(
        active.flatMap((p) => p.record.grants.map((g) => g.merchantId).filter((id) => id !== null)),
      ).size,
      staff: staff.length,
      staffWithTwoStep: staff.filter((p) => p.row.twoStep === true).length,
      adminsWithoutTwoStep: admins.filter((p) => p.row.twoStep !== true).length,
      invited: invited.length,
      invitedLast7Days: invited.filter((p) => p.row.createdAt >= weekAgo).length,
    });
  }

  user(userId: string): Promise<ConsoleUserRecord | null> {
    return Promise.resolve(this.find(userId)?.record ?? null);
  }

  fullAdmins(): Promise<string[]> {
    return Promise.resolve(
      this.people
        .filter(
          (p) =>
            p.row.status === "active" &&
            p.record.grants.some((g) => g.role === "admin" && g.consoleRoleId === null),
        )
        .map((p) => p.row.id),
    );
  }

  setName(userId: string, fullName: string): Promise<void> {
    const person = this.find(userId);
    if (person) person.row = { ...person.row, name: fullName };
    return Promise.resolve();
  }

  setConsoleRole(grantId: string, consoleRoleId: string | null): Promise<void> {
    for (const person of this.people) {
      person.record = {
        ...person.record,
        grants: person.record.grants.map((g) => (g.id === grantId ? { ...g, consoleRoleId } : g)),
      };
      person.row = {
        ...person.row,
        grants: person.row.grants.map((g) =>
          g.id === grantId ? { ...g, consoleRoleId, consoleRoleName: consoleRoleId } : g,
        ),
      };
    }
    return Promise.resolve();
  }

  setStatus(userId: string, status: "active" | "suspended"): Promise<void> {
    const person = this.find(userId);
    if (person) {
      const shown = status === "active" ? "active" : "disabled";
      person.row = { ...person.row, status: shown };
      person.record = { ...person.record, status: shown };
    }
    return Promise.resolve();
  }

  removeGrant(grantId: string): Promise<boolean> {
    const person = this.people.find((p) => p.record.grants.some((g) => g.id === grantId));
    if (!person) return Promise.resolve(false);
    person.record = {
      ...person.record,
      grants: person.record.grants.filter((g) => g.id !== grantId),
    };
    person.row = { ...person.row, grants: person.row.grants.filter((g) => g.id !== grantId) };
    return Promise.resolve(true);
  }

  ownerOfGrant(grantId: string): Promise<string | null> {
    const person = this.people.find((p) => p.record.grants.some((g) => g.id === grantId));
    return Promise.resolve(person?.row.id ?? null);
  }

  private find(userId: string): FakePerson | undefined {
    return this.people.find((p) => p.row.id === userId);
  }

  private matching(filter: ConsoleUserFilter): FakePerson[] {
    return this.people.filter((p) => {
      if (filter.role && !p.row.grants.some((g) => g.role === filter.role)) return false;
      if (filter.twoStep === "on" && p.row.twoStep !== true) return false;
      if (filter.twoStep === "off" && p.row.twoStep !== false) return false;
      if (filter.q) {
        const needle = filter.q.toLowerCase();
        const text = `${p.row.name ?? ""} ${p.row.email ?? ""}`.toLowerCase();
        if (!text.includes(needle)) return false;
      }
      return true;
    });
  }
}

function inTab(person: FakePerson, tab: ConsoleUserTab): boolean {
  const roles = person.row.grants.map((g) => g.role);
  switch (tab) {
    case "all":
      return true;
    case "admins":
      return roles.includes("admin") || roles.includes("coordinator");
    case "merchant_staff":
      return roles.includes("merchant_owner") || roles.includes("merchant_staff");
    case "riders":
      return roles.includes("rider");
    case "invited":
      return person.row.status === "invited";
    case "disabled":
      return person.row.status === "disabled";
  }
}

/** The audit log as the Activity logs screen reads it, in memory (newest first). */
export class FakeConsoleLogs implements IConsoleLogsQuery {
  readonly entries: ConsoleLogRow[] = [];

  rows(
    filter: ConsoleLogFilter,
    sets: LogActionSets,
    window: PageWindow,
  ): Promise<ConsoleLogRow[]> {
    return Promise.resolve(
      page(
        this.matching(filter).filter((e) => logInTab(e, filter.tab, sets)),
        window,
      ),
    );
  }

  counts(
    filter: Omit<ConsoleLogFilter, "tab">,
    sets: LogActionSets,
  ): Promise<Record<ConsoleLogTab, number>> {
    const matching = this.matching({ ...filter, tab: "all" });
    return Promise.resolve(
      Object.fromEntries(
        CONSOLE_LOG_TABS.map((tab) => [tab, matching.filter((e) => logInTab(e, tab, sets)).length]),
      ) as Record<ConsoleLogTab, number>,
    );
  }

  stats(since: Date, sets: LogActionSets): Promise<ConsoleLogStats> {
    const today = this.entries.filter((e) => e.at >= since);
    return Promise.resolve({
      events: today.length,
      people: new Set(today.map((e) => e.actorId).filter((id) => id !== null)).size,
      systemEvents: today.filter((e) => e.actorId === null && !sets.signIns.includes(e.action))
        .length,
      changes: today.filter((e) => logInTab(e, "changes", sets)).length,
      warnings: today.filter((e) => sets.warnings.includes(e.action)).length,
      critical: today.filter((e) => sets.critical.includes(e.action)).length,
    });
  }

  actors(since: Date): Promise<{ id: string; name: string }[]> {
    const seen = new Map<string, string>();
    for (const e of this.entries) {
      if (e.at >= since && e.actorId && e.actorName) seen.set(e.actorId, e.actorName);
    }
    return Promise.resolve(
      [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  private matching(filter: ConsoleLogFilter): ConsoleLogRow[] {
    return [...this.entries]
      .filter((e) => e.at >= filter.from && e.at < filter.to)
      .filter((e) =>
        filter.actor === undefined
          ? true
          : filter.actor === "system"
            ? e.actorId === null
            : e.actorId === filter.actor,
      )
      .filter((e) => {
        if (!filter.q) return true;
        const needle = filter.q.toLowerCase();
        return [e.action, e.entityLabel ?? "", e.actorName ?? ""].some((text) =>
          text.toLowerCase().includes(needle),
        );
      })
      .sort((a, b) => b.at.getTime() - a.at.getTime());
  }
}

function logInTab(entry: ConsoleLogRow, tab: ConsoleLogTab, sets: LogActionSets): boolean {
  switch (tab) {
    case "all":
      return true;
    case "changes":
      return !sets.signIns.includes(entry.action) && !sets.reads.includes(entry.action);
    case "sign_ins":
      return sets.signIns.includes(entry.action);
    case "warnings":
      return sets.warnings.includes(entry.action);
    case "critical":
      return sets.critical.includes(entry.action);
  }
}
