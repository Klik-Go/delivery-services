"use client";

import type { ConsoleUserRow, ConsoleUserStats, RecordPage } from "@klikgo/core";
import {
  CONSOLE_USER_ROLES,
  CONSOLE_USER_TABS,
  INVITABLE_ROLES,
  type AppRole,
  type ConsoleModule,
  type ConsoleUserTab,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Pencil, Send, UserCheck, UserX, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { useConsoleCan } from "./console-access";
import { activityKey, ActivityList } from "./records/activity-list";
import { StatusPill } from "./records/labels";
import {
  ConfirmDialog,
  DetailGrid,
  FormDialog,
  RecordDrawer,
  useToast,
} from "./records/record-dialogs";
import {
  DESK,
  FilterSelect,
  KpiGrid,
  Pagination,
  RecordHeader,
  RecordList,
  RecordPanel,
  RecordState,
  RecordTabs,
  SearchBox,
  SelectInput,
  Toolbar,
  useCount,
  useStamp,
  type Column,
} from "./records/record-kit";
import { recordsUrl, useRecords } from "./records/records-query";

type Page = Wire<RecordPage<ConsoleUserRow, ConsoleUserTab, ConsoleUserStats>>;
type Row = Page["rows"][number];
type Grant = Row["grants"][number];

/** A store or area an invite can be scoped to. */
export interface ScopeOption {
  readonly id: string;
  readonly name: string;
}

interface AssignableRole {
  readonly id: string;
  readonly name: string;
  readonly baseRole: "admin" | "coordinator";
  /** Set for a module's ready-made role ("Riders admin"), shown in the reader's language. */
  readonly module: ConsoleModule | null;
}

/** A console role's name as the Users screen shows it. */
function useRoleLabel(): (role: AssignableRole) => string {
  const tRoles = useTranslations("ConsoleRoles");
  const tAccess = useTranslations("ConsoleAccess");
  return (role) =>
    role.module
      ? tRoles("moduleRole.name", { module: tAccess(`modules.${role.module}`) })
      : role.name;
}

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

const CONSOLE_BASES: readonly AppRole[] = ["admin", "coordinator"];

/** The console roles (ready-made and custom) an admin or coordinator grant can use. */
function useAssignableRoles(enabled: boolean): readonly AssignableRole[] {
  const tRecords = useTranslations("Records");
  const roles = useQuery({
    queryKey: ["console-records", "users", "console-roles"],
    queryFn: () =>
      fetchData<AssignableRole[]>("/api/admin/console/users/console-roles", tRecords("failed")),
    enabled,
  });
  return roles.data ?? [];
}

/**
 * Admin canvas "Users": everyone who signs in to KlikGo's admin, merchant and rider tools. Admins
 * invite staff (riders sign up in the rider app), rename people, narrow an admin or coordinator
 * with a custom role, take one staff role away, reset two-step sign-in and resend invites.
 * Nobody is deleted: "Disable" ends their access and keeps their history.
 */
export function UsersRecords({
  merchants,
  zones,
}: {
  readonly merchants: readonly ScopeOption[];
  readonly zones: readonly ScopeOption[];
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const can = useConsoleCan();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const [tab, setTab] = useState<ConsoleUserTab>("all");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [twoStep, setTwoStep] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, role, twoStep, page };
  const list = useRecords<Page>("users", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [acting, setActing] = useState<{ row: Row; action: UserAction } | null>(null);
  const [removing, setRemoving] = useState<{ row: Row; grant: Grant } | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "users"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const roleName = (grant: Grant): string =>
    grant.consoleRoleName ?? tAccess(`roles.${grant.role}`);
  const statusPill = (row: Row): JSX.Element =>
    row.status === "active" ? (
      <StatusPill tone="certified" label={t("status.active")} />
    ) : row.status === "invited" ? (
      <StatusPill tone="awaiting" label={t("status.invited")} />
    ) : (
      <StatusPill tone="muted" label={t("status.disabled")} />
    );
  const twoStepPill = (row: Row): JSX.Element =>
    row.twoStep === null ? (
      <span className="text-ink-muted">{t("twoStep.na")}</span>
    ) : row.twoStep ? (
      <StatusPill tone="certified" label={t("twoStep.on")} />
    ) : (
      <StatusPill tone="seal" label={t("twoStep.off")} />
    );

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    { key: "user", header: t("columns.user"), cell: (row) => <Person row={row} /> },
    {
      key: "role",
      header: t("columns.role"),
      card: true,
      cell: (row) => row.grants.map(roleName).join(", ") || "—",
    },
    { key: "twoStep", header: t("columns.twoStep"), card: true, cell: twoStepPill },
    {
      key: "lastActive",
      header: t("columns.lastActive"),
      card: true,
      cell: (row) => (
        <span className="whitespace-nowrap">
          {row.lastActiveAt ? stamp(row.lastActiveAt) : t("never")}
        </span>
      ),
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  const openAction = (row: Row, action: UserAction) => {
    setActing({ row, action });
    setViewing(null);
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-users">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/users/export", params)}
        createLabel={can("users.create") ? t("create") : undefined}
        onCreate={can("users.create") ? () => setInviting(true) : undefined}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.admins"),
              value: count(stats.admins),
              note: t("kpi.fullAdmins", { count: stats.fullAdmins }),
            },
            {
              label: t("kpi.merchantStaff"),
              value: count(stats.merchantStaff),
              note: t("kpi.stores", { count: stats.stores }),
            },
            {
              label: t("kpi.twoStep"),
              value:
                stats.staff > 0
                  ? t("kpi.share", {
                      share: Math.round((stats.staffWithTwoStep / stats.staff) * 100),
                    })
                  : "—",
              note: t("kpi.adminsWithout", { count: stats.adminsWithoutTwoStep }),
              tone: stats.adminsWithoutTwoStep > 0 ? "bad" : "good",
            },
            {
              label: t("kpi.invited"),
              value: count(stats.invited),
              note: t("kpi.invitedWeek", { count: stats.invitedLast7Days }),
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_USER_TABS.map((id) => ({
            id,
            label: t(`tabs.${id}`),
            count: data?.counts[id],
          }))}
        />
        <Toolbar>
          <SearchBox
            label={t("search")}
            placeholder={t("searchPlaceholder")}
            value={q}
            onChange={(value) => filter(() => setQ(value))}
          />
          <FilterSelect
            label={t("columns.role")}
            value={role}
            onChange={(value) => filter(() => setRole(value))}
            options={[
              { value: "", label: t("anyRole") },
              ...CONSOLE_USER_ROLES.map((value) => ({
                value,
                label: tAccess(`roles.${value}`),
              })),
            ]}
          />
          <FilterSelect
            label={t("columns.twoStep")}
            value={twoStep}
            onChange={(value) => filter(() => setTwoStep(value))}
            options={[
              { value: "", label: t("anyTwoStep") },
              { value: "on", label: t("twoStep.on") },
              { value: "off", label: t("twoStep.off") },
            ]}
          />
        </Toolbar>
        <RecordState
          pending={list.isPending}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
        />
        {data ? (
          <>
            <RecordList
              caption={t("title")}
              columns={columns}
              rows={data.rows}
              rowKey={(row) => row.id}
              title={(row) => <Person row={row} />}
              status={statusPill}
              empty={q || role || twoStep ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: (row) => row.name ?? row.email ?? t("unnamed"),
                onView: setViewing,
                onEdit: can("users.edit") ? setEditing : undefined,
                onDelete: can("users.delete") ? (row) => openAction(row, "disable") : undefined,
                deleteLabel: t("disable"),
                deleteIcon: UserX,
                can: (_action, row) => row.status !== "disabled",
              }}
            />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              noun={t("noun")}
              onPage={setPage}
            />
          </>
        ) : null}
      </RecordPanel>

      <RecordDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        eyebrow={t("details")}
        title={viewing ? (viewing.name ?? viewing.email ?? t("unnamed")) : ""}
        footer={
          viewing ? (
            <DrawerActions
              row={viewing}
              onAction={(action) => openAction(viewing, action)}
              onEdit={() => {
                setEditing(viewing);
                setViewing(null);
              }}
            />
          ) : null
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("email"), value: viewing.email ?? "—" },
                {
                  label: t("mobile"),
                  value: viewing.phoneLast4 ? t("phoneEnding", { last4: viewing.phoneLast4 }) : "—",
                },
                { label: t("columns.status"), value: statusPill(viewing) },
                { label: t("columns.twoStep"), value: twoStepPill(viewing) },
                {
                  label: t("columns.lastActive"),
                  value: viewing.lastActiveAt ? stamp(viewing.lastActiveAt) : t("never"),
                },
                { label: t("joined"), value: stamp(viewing.createdAt) },
                ...(viewing.inviteExpiresAt
                  ? [{ label: t("inviteExpires"), value: stamp(viewing.inviteExpiresAt) }]
                  : []),
              ]}
            />
            <section aria-labelledby="user-roles-heading" className="flex flex-col gap-2">
              <h3 id="user-roles-heading" className="text-record text-ink font-semibold">
                {t("rolesHeading")}
              </h3>
              <ul className="flex flex-col gap-2" data-testid="user-grants">
                {viewing.grants.map((grant) => (
                  <li
                    key={grant.id}
                    className="rounded-control border-rule flex items-center justify-between gap-3 border px-3 py-2"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-record text-ink font-semibold">{roleName(grant)}</span>
                      <span className="text-label text-ink-muted">
                        {grant.consoleRoleName ? `${tAccess(`roles.${grant.role}`)} · ` : ""}
                        {grant.merchantName ?? grant.zoneName ?? t("allAreas")}
                      </span>
                    </span>
                    {can("users.delete") && grant.role !== "rider" ? (
                      <Button
                        variant="secondary"
                        className={DESK}
                        aria-label={t("removeRoleNamed", { role: roleName(grant) })}
                        onClick={() => {
                          setRemoving({ row: viewing, grant });
                          setViewing(null);
                        }}
                      >
                        <X aria-hidden className="size-4" />
                        {t("removeRole")}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
            <ActivityList
              url={`/api/admin/console/users/${viewing.id}/activity`}
              queryKey={["console-activity", "users", viewing.id]}
              label={(action) =>
                t.has(`activity.${activityKey(action)}`)
                  ? t(`activity.${activityKey(action)}`)
                  : t("activity.other")
              }
            />
          </div>
        ) : null}
      </RecordDrawer>

      <InviteDialog
        open={inviting}
        merchants={merchants}
        zones={zones}
        onClose={() => setInviting(false)}
        onInvited={(name, path) => {
          setInviting(false);
          refresh();
          show(t("invited", { name }));
          setLink(path);
        }}
      />
      <LinkDialog path={link} onClose={() => setLink(null)} />
      <EditUserDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSaved={(name) => {
          setEditing(null);
          refresh();
          show(t("saved", { name }));
        }}
      />
      <UserActionDialog
        target={acting}
        onClose={() => setActing(null)}
        onDone={(action, name, path) => {
          setActing(null);
          refresh();
          show(t(`done.${action}`, { name }));
          if (path) setLink(path);
        }}
      />
      <RemoveRoleDialog
        target={removing}
        roleName={removing ? roleName(removing.grant) : ""}
        onClose={() => setRemoving(null)}
        onDone={(name) => {
          setRemoving(null);
          refresh();
          show(t("roleRemoved", { name }));
        }}
      />
    </div>
  );
}

type UserAction = "disable" | "enable" | "resetTwoStep" | "resendInvite";

const ACTION_PATH: Record<UserAction, string> = {
  disable: "disable",
  enable: "enable",
  resetTwoStep: "reset-two-step",
  resendInvite: "resend-invite",
};

function Person({ row }: { readonly row: Row }): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{row.name ?? t("unnamed")}</span>
      <span className="text-label text-ink-muted truncate">
        {row.email ?? (row.phoneLast4 ? t("phoneEnding", { last4: row.phoneLast4 }) : "")}
      </span>
    </span>
  );
}

/** The drawer's buttons, each shown only when the viewer's role allows it and it applies. */
function DrawerActions({
  row,
  onAction,
  onEdit,
}: {
  readonly row: Row;
  readonly onAction: (action: UserAction) => void;
  readonly onEdit: () => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const can = useConsoleCan();
  return (
    <>
      {can("users.edit") && row.twoStep === true ? (
        <Button variant="secondary" className={DESK} onClick={() => onAction("resetTwoStep")}>
          <KeyRound aria-hidden className="size-4" />
          {t("resetTwoStep")}
        </Button>
      ) : null}
      {can("users.create") && row.status === "invited" ? (
        <Button variant="secondary" className={DESK} onClick={() => onAction("resendInvite")}>
          <Send aria-hidden className="size-4" />
          {t("resendInvite")}
        </Button>
      ) : null}
      {can("users.delete") ? (
        row.status === "disabled" ? (
          <Button variant="secondary" className={DESK} onClick={() => onAction("enable")}>
            <UserCheck aria-hidden className="size-4" />
            {t("enable")}
          </Button>
        ) : (
          <Button variant="secondary" className={DESK} onClick={() => onAction("disable")}>
            <UserX aria-hidden className="size-4" />
            {t("disable")}
          </Button>
        )
      ) : null}
      {can("users.edit") && row.status !== "disabled" ? (
        <Button className={DESK} onClick={onEdit}>
          <Pencil aria-hidden className="size-4" />
          {t("edit")}
        </Button>
      ) : null}
    </>
  );
}

interface InviteDraft {
  fullName: string;
  email: string;
  role: (typeof INVITABLE_ROLES)[number];
  merchantId: string;
  zoneId: string;
  consoleRoleId: string;
}

const EMPTY_INVITE: InviteDraft = {
  fullName: "",
  email: "",
  role: "merchant_owner",
  merchantId: "",
  zoneId: "",
  consoleRoleId: "",
};

function InviteDialog({
  open,
  merchants,
  zones,
  onClose,
  onInvited,
}: {
  readonly open: boolean;
  readonly merchants: readonly ScopeOption[];
  readonly zones: readonly ScopeOption[];
  readonly onClose: () => void;
  readonly onInvited: (name: string, invitePath: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const assignable = useAssignableRoles(open);
  const roleLabel = useRoleLabel();
  const ids = {
    name: useId(),
    email: useId(),
    role: useId(),
    store: useId(),
    zone: useId(),
    consoleRole: useId(),
  };
  const [draft, setDraft] = useState<InviteDraft>(EMPTY_INVITE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  if (seen !== open) {
    setSeen(open);
    setDraft(EMPTY_INVITE);
    setError(null);
  }
  const set = <K extends keyof InviteDraft>(key: K, value: InviteDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const needsStore = draft.role === "merchant_owner" || draft.role === "merchant_staff";
  const roleChoices = assignable.filter((role) => role.baseRole === draft.role);

  const save = () => {
    setBusy(true);
    setError(null);
    void requestJson<{ userId: string; invitePath: string }>(
      "POST",
      "/api/admin/console/users",
      {
        fullName: draft.fullName,
        email: draft.email.trim(),
        role: draft.role,
        merchantId: needsStore ? draft.merchantId : "",
        zoneId: draft.role === "coordinator" ? draft.zoneId : "",
        consoleRoleId: CONSOLE_BASES.includes(draft.role) ? draft.consoleRoleId : "",
      },
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) onInvited(draft.fullName.trim(), result.data.invitePath);
      else setError(result.message);
    });
  };

  const text = (key: "fullName" | "email", id: string, label: string, type: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={draft[key]}
        maxLength={key === "email" ? 254 : 120}
        autoComplete="off"
        onChange={(e) => set(key, e.target.value)}
        className={INPUT}
      />
    </div>
  );

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("inviteTitle")}
      submitLabel={t("sendInvite")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <p className="text-record text-ink-muted">{t("inviteLead")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {text("fullName", ids.name, t("name"), "text")}
        {text("email", ids.email, t("email"), "email")}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.role} className="text-record text-ink font-medium">
            {t("columns.role")}
          </label>
          <SelectInput
            id={ids.role}
            value={draft.role}
            onChange={(e) => {
              const next = INVITABLE_ROLES.find((value) => value === e.target.value);
              if (next) setDraft((current) => ({ ...current, role: next, consoleRoleId: "" }));
            }}
          >
            {INVITABLE_ROLES.map((value) => (
              <option key={value} value={value}>
                {tAccess(`roles.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
        {needsStore ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.store} className="text-record text-ink font-medium">
              {t("store")}
            </label>
            <SelectInput
              id={ids.store}
              value={draft.merchantId}
              onChange={(e) => set("merchantId", e.target.value)}
            >
              <option value="">{t("pickStore")}</option>
              {merchants.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </SelectInput>
          </div>
        ) : null}
        {draft.role === "coordinator" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.zone} className="text-record text-ink font-medium">
              {t("area")}
            </label>
            <SelectInput
              id={ids.zone}
              value={draft.zoneId}
              onChange={(e) => set("zoneId", e.target.value)}
            >
              <option value="">{t("pickArea")}</option>
              {zones.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </SelectInput>
          </div>
        ) : null}
        {CONSOLE_BASES.includes(draft.role) ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.consoleRole} className="text-record text-ink font-medium">
              {t("consoleRole")}
            </label>
            <SelectInput
              id={ids.consoleRole}
              value={draft.consoleRoleId}
              onChange={(e) => set("consoleRoleId", e.target.value)}
            >
              <option value="">{t("fullRole", { role: tAccess(`roles.${draft.role}`) })}</option>
              {roleChoices.map((option) => (
                <option key={option.id} value={option.id}>
                  {roleLabel(option)}
                </option>
              ))}
            </SelectInput>
          </div>
        ) : null}
      </div>
    </FormDialog>
  );
}

/** Shows the one-time invite link to copy and share (no email provider yet). */
function LinkDialog({
  path,
  onClose,
}: {
  readonly path: string | null;
  readonly onClose: () => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const [copied, setCopied] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  if (seen !== path) {
    setSeen(path);
    setCopied(false);
  }
  const url = path ? new URL(path, window.location.origin).toString() : "";
  return (
    <FormDialog
      open={path !== null}
      onClose={onClose}
      title={t("linkTitle")}
      submitLabel={copied ? t("copied") : t("copyLink")}
      busyLabel={t("copyLink")}
      busy={false}
      error={null}
      onSubmit={() => {
        void navigator.clipboard
          .writeText(url)
          .then(() => setCopied(true))
          .catch(() => setCopied(false));
      }}
    >
      <p className="text-record text-ink-muted">{t("linkLead")}</p>
      <p
        className="rounded-control bg-sheet-alt text-label text-ink border-rule flex items-start gap-2 border p-3 font-mono break-all"
        data-testid="invite-link"
      >
        <Copy aria-hidden className="mt-0.5 size-4 shrink-0" />
        {url}
      </p>
    </FormDialog>
  );
}

/** Rename someone, and pick the console role each of their admin or coordinator roles uses. */
function EditUserDialog({
  row,
  onClose,
  onSaved,
}: {
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const assignable = useAssignableRoles(row !== null);
  const roleLabel = useRoleLabel();
  const ids = { name: useId(), reason: useId() };
  const roleSelect = useId();
  const [name, setName] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<Row | null>(null);
  if (seen !== row) {
    setSeen(row);
    setName(row?.name ?? "");
    setChoices(Object.fromEntries((row?.grants ?? []).map((g) => [g.id, g.consoleRoleId ?? ""])));
    setReason("");
    setError(null);
  }
  const consoleGrants = (row?.grants ?? []).filter((g) => CONSOLE_BASES.includes(g.role));

  const save = () => {
    if (!row) return;
    const consoleRoles = Object.fromEntries(
      consoleGrants
        .filter((g) => (choices[g.id] ?? "") !== (g.consoleRoleId ?? ""))
        .map((g) => [g.id, choices[g.id] ? choices[g.id] : null]),
    );
    const trimmed = name.trim();
    setBusy(true);
    setError(null);
    void requestJson<unknown>(
      "PATCH",
      `/api/admin/console/users/${row.id}`,
      {
        ...(trimmed !== (row.name ?? "") ? { fullName: trimmed } : {}),
        ...(Object.keys(consoleRoles).length > 0 ? { consoleRoles } : {}),
        reason,
      },
      tRecords("failed"),
    ).then((result) => {
      setBusy(false);
      if (result.ok) onSaved(trimmed || (row.email ?? ""));
      else setError(result.message);
    });
  };

  return (
    <FormDialog
      open={row !== null}
      onClose={onClose}
      title={t("editTitle", { name: row?.name ?? row?.email ?? "" })}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.name} className="text-record text-ink font-medium">
          {t("name")}
        </label>
        <input
          id={ids.name}
          value={name}
          maxLength={120}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          className={INPUT}
        />
      </div>
      {consoleGrants.map((grant, index) => {
        const id = `${roleSelect}-${String(index)}`;
        return (
          <div key={grant.id} className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-record text-ink font-medium">
              {t("consoleRoleFor", {
                role: tAccess(`roles.${grant.role}`),
                scope: grant.zoneName ?? t("allAreas"),
              })}
            </label>
            <SelectInput
              id={id}
              value={choices[grant.id] ?? ""}
              onChange={(e) =>
                setChoices((current) => ({ ...current, [grant.id]: e.target.value }))
              }
            >
              <option value="">{t("fullRole", { role: tAccess(`roles.${grant.role}`) })}</option>
              {assignable
                .filter((option) => option.baseRole === grant.role)
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {roleLabel(option)}
                  </option>
                ))}
            </SelectInput>
          </div>
        );
      })}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.reason} className="text-record text-ink font-medium">
          {t("reason")}
        </label>
        <input
          id={ids.reason}
          value={reason}
          maxLength={300}
          autoComplete="off"
          onChange={(e) => setReason(e.target.value)}
          className={INPUT}
        />
      </div>
    </FormDialog>
  );
}

function UserActionDialog({
  target,
  onClose,
  onDone,
}: {
  readonly target: { row: Row; action: UserAction } | null;
  readonly onClose: () => void;
  readonly onDone: (action: UserAction, name: string, invitePath: string | null) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = target?.action ?? "disable";
  const name = target ? (target.row.name ?? target.row.email ?? t("unnamed")) : "";
  const needsReason = action !== "resendInvite";
  return (
    <ConfirmDialog
      open={target !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t(`confirm.${action}Title`, { name })}
      body={t(`confirm.${action}Body`)}
      confirmLabel={t(action)}
      tone={action === "disable" || action === "resetTwoStep" ? "danger" : "safe"}
      icon={
        action === "disable"
          ? UserX
          : action === "enable"
            ? UserCheck
            : action === "resetTwoStep"
              ? KeyRound
              : Send
      }
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={needsReason ? { label: t("reason") } : undefined}
      onConfirm={(reason) => {
        if (!target) return;
        setBusy(true);
        setError(null);
        void requestJson<{ invitePath?: string }>(
          "POST",
          `/api/admin/console/users/${target.row.id}/${ACTION_PATH[action]}`,
          needsReason ? { reason } : undefined,
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(action, name, result.data.invitePath ?? null);
          else setError(result.message);
        });
      }}
    />
  );
}

function RemoveRoleDialog({
  target,
  roleName,
  onClose,
  onDone,
}: {
  readonly target: { row: Row; grant: Grant } | null;
  readonly roleName: string;
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleUsers");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = target ? (target.row.name ?? target.row.email ?? t("unnamed")) : "";
  return (
    <ConfirmDialog
      open={target !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t("removeTitle", { role: roleName, name })}
      body={t("removeBody")}
      confirmLabel={t("removeRole")}
      tone="danger"
      icon={X}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("reason") }}
      onConfirm={(reason) => {
        if (!target) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/console/users/grants/${target.grant.id}/remove`,
          { reason },
          tRecords("failed"),
        ).then((result) => {
          setBusy(false);
          if (result.ok) onDone(name);
          else setError(result.message);
        });
      }}
    />
  );
}
