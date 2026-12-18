"use client";

import {
  BUILT_IN_CONSOLE_PERMISSIONS,
  type ConsoleRoleRow,
  type ConsoleRoleStats,
  type RecordPage,
} from "@klikgo/core";
import {
  CONSOLE_MODULES,
  CONSOLE_OPERATIONS,
  CONSOLE_PERMISSIONS,
  CONSOLE_ROLE_BASES,
  CONSOLE_ROLE_SCOPES,
  CONSOLE_ROLE_TABS,
  operationsOf,
  type ConsolePermission,
  type ConsoleRoleBase,
  type ConsoleRoleTab,
} from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Minus, Pencil, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { requestJson } from "@/lib/post-json";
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

type Page = Wire<RecordPage<ConsoleRoleRow, ConsoleRoleTab, ConsoleRoleStats>>;
type Row = Page["rows"][number];

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
const TEXTAREA =
  "rounded-control border-rule-strong bg-sheet text-body text-ink min-h-20 w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * Admin canvas "Roles and permissions". Built-in roles (admin, area coordinator, merchant owner
 * and staff, rider) are shown read-only: the code and the database define them. Each module's
 * ready-made role ("Riders admin", Phase 14.7) is read-only too, and listed with them. A custom role is
 * built on the admin role (all areas) or the coordinator role (their area) and switches some of
 * its console modules off, so it never grants more than its base. Custom roles are archived, not
 * deleted, once nobody holds them.
 */
export function RolesRecords(): JSX.Element {
  const t = useTranslations("ConsoleRoles");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const count = useCount();
  const stamp = useStamp();
  const can = useConsoleCan();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const [tab, setTab] = useState<ConsoleRoleTab>("all");
  const [q, setQ] = useState("");
  const [scope, setScope] = useState("");
  const [page, setPage] = useState(1);
  const params = { tab, q, scope, page };
  const list = useRecords<Page>("roles", params, tRecords("failed"));

  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<Row | null>(null);
  const [restoring, setRestoring] = useState<Row | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["console-records", "roles"] });
    void queryClient.invalidateQueries({ queryKey: ["console-records", "users"] });
  }, [queryClient]);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const typePill = (row: Row): JSX.Element =>
    row.builtIn ? (
      <StatusPill tone="action" label={t("type.builtIn")} />
    ) : row.module ? (
      <StatusPill tone="action" label={t("type.readyMade")} />
    ) : row.archivedAt ? (
      <StatusPill tone="muted" label={t("type.archived")} />
    ) : (
      <StatusPill tone="certified" label={t("type.custom")} />
    );
  const nameOf = (row: Row): string =>
    row.builtIn
      ? tAccess(`roles.${row.builtIn}`)
      : row.module
        ? t("moduleRole.name", { module: tAccess(`modules.${row.module}`) })
        : row.name;
  const descriptionOf = (row: Row): string | null =>
    row.builtIn
      ? t(`builtInDescription.${row.builtIn}`)
      : row.module
        ? row.module === "logs"
          ? t("moduleRole.logsDescription")
          : t("moduleRole.description", { module: tAccess(`modules.${row.module}`) })
        : row.description;
  /** Built-in and ready-made roles can only be viewed. */
  const readOnly = (row: Row): boolean => row.builtIn !== null || row.module !== null;
  const permissionCount = (row: Row): string =>
    row.permissions.length === 0
      ? t("noConsole")
      : t("permissionCount", { count: row.permissions.length, total: CONSOLE_PERMISSIONS.length });

  const data = list.data;
  const stats = data?.stats;
  const columns: Column<Row>[] = [
    {
      key: "role",
      header: t("columns.role"),
      cell: (row) => <RoleName name={nameOf(row)} description={descriptionOf(row)} />,
    },
    {
      key: "users",
      header: t("columns.users"),
      numeric: true,
      card: true,
      cell: (row) => count(row.users),
    },
    { key: "permissions", header: t("columns.permissions"), card: true, cell: permissionCount },
    {
      key: "scope",
      header: t("columns.scope"),
      card: true,
      cell: (row) => t(`scopes.${row.scope}`),
    },
    { key: "type", header: t("columns.type"), cell: typePill },
    {
      key: "updated",
      header: t("columns.updated"),
      card: true,
      cell: (row) => (
        <span className="whitespace-nowrap">{row.updatedAt ? stamp(row.updatedAt) : "—"}</span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-roles">
      {toast}
      <RecordHeader
        title={t("title")}
        lead={t("lead")}
        exportHref={recordsUrl("/api/admin/console/roles/export", params)}
        createLabel={can("roles.create") ? t("create") : undefined}
        onCreate={can("roles.create") ? () => setCreating(true) : undefined}
      />
      {stats ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.roles"),
              value: count(stats.total),
              note: t("kpi.custom", { count: stats.custom }),
            },
            {
              label: t("kpi.consoleUsers"),
              value: count(stats.consoleUsers),
              note: t("kpi.consoleUsersNote"),
            },
            {
              label: t("kpi.withDelete"),
              value: count(stats.withDelete),
              note: t("kpi.withDeleteNote"),
              tone: "neutral",
            },
            {
              label: t("kpi.lastChange"),
              value: stats.lastChange ? stamp(stats.lastChange.at) : "—",
              note: stats.lastChange
                ? t("kpi.by", { name: stats.lastChange.by ?? t("kpi.system") })
                : t("kpi.noChanges"),
            },
          ]}
        />
      ) : null}
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={CONSOLE_ROLE_TABS.map((id) => ({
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
            label={t("columns.scope")}
            value={scope}
            onChange={(value) => filter(() => setScope(value))}
            options={[
              { value: "", label: t("anyScope") },
              ...CONSOLE_ROLE_SCOPES.map((value) => ({ value, label: t(`scopes.${value}`) })),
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
              title={(row) => <RoleName name={nameOf(row)} description={null} />}
              status={typePill}
              empty={q || scope ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{
                name: nameOf,
                onView: setViewing,
                onEdit: can("roles.edit") ? setEditing : undefined,
                onDelete: can("roles.delete") ? setArchiving : undefined,
                deleteLabel: t("archive"),
                deleteIcon: Archive,
                can: (_action, row) => !readOnly(row) && row.archivedAt === null,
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
        title={viewing ? nameOf(viewing) : ""}
        footer={
          viewing && !readOnly(viewing) ? (
            viewing.archivedAt ? (
              can("roles.delete") ? (
                <Button
                  className={DESK}
                  onClick={() => {
                    setRestoring(viewing);
                    setViewing(null);
                  }}
                >
                  <RotateCcw aria-hidden className="size-4" />
                  {t("restore")}
                </Button>
              ) : null
            ) : (
              <>
                {can("roles.delete") ? (
                  <Button
                    variant="secondary"
                    className={DESK}
                    onClick={() => {
                      setArchiving(viewing);
                      setViewing(null);
                    }}
                  >
                    <Archive aria-hidden className="size-4" />
                    {t("archive")}
                  </Button>
                ) : null}
                {can("roles.edit") ? (
                  <Button
                    className={DESK}
                    onClick={() => {
                      setEditing(viewing);
                      setViewing(null);
                    }}
                  >
                    <Pencil aria-hidden className="size-4" />
                    {t("edit")}
                  </Button>
                ) : null}
              </>
            )
          ) : null
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            {viewing.builtIn ? (
              <p className="text-record text-ink-muted">{t("builtInNote")}</p>
            ) : viewing.module ? (
              <p className="text-record text-ink-muted">{t("moduleRole.note")}</p>
            ) : null}
            <DetailGrid
              items={[
                {
                  label: t("description"),
                  value: descriptionOf(viewing) ?? t("noDescription"),
                  wide: true,
                },
                { label: t("baseRole"), value: tAccess(`roles.${viewing.baseRole}`) },
                { label: t("columns.scope"), value: t(`scopes.${viewing.scope}`) },
                { label: t("columns.users"), value: count(viewing.users) },
                { label: t("columns.permissions"), value: permissionCount(viewing) },
                { label: t("columns.type"), value: typePill(viewing) },
                {
                  label: t("columns.updated"),
                  value: viewing.updatedAt ? stamp(viewing.updatedAt) : "—",
                },
              ]}
            />
            {viewing.permissions.length > 0 ? (
              <PermissionTable granted={viewing.permissions} />
            ) : null}
            {readOnly(viewing) ? null : (
              <ActivityList
                url={`/api/admin/console/roles/${viewing.id}/activity`}
                queryKey={["console-activity", "roles", viewing.id]}
                label={(action) =>
                  t.has(`activity.${activityKey(action)}`)
                    ? t(`activity.${activityKey(action)}`)
                    : t("activity.other")
                }
              />
            )}
          </div>
        ) : null}
      </RecordDrawer>

      <RoleFormDialog
        open={creating || editing !== null}
        row={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(name, added) => {
          setCreating(false);
          setEditing(null);
          refresh();
          show(added ? t("added", { name }) : t("saved", { name }));
        }}
      />
      <RoleStateDialog
        row={archiving}
        action="archive"
        onClose={() => setArchiving(null)}
        onDone={(name) => {
          setArchiving(null);
          refresh();
          show(t("archived", { name }));
        }}
      />
      <RoleStateDialog
        row={restoring}
        action="restore"
        onClose={() => setRestoring(null)}
        onDone={(name) => {
          setRestoring(null);
          refresh();
          show(t("restored", { name }));
        }}
      />
    </div>
  );
}

function RoleName({
  name,
  description,
}: {
  readonly name: string;
  readonly description: string | null;
}): JSX.Element {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold">{name}</span>
      {description ? (
        <span className="text-label text-ink-muted line-clamp-1">{description}</span>
      ) : null}
    </span>
  );
}

/** Read-only module × operation table of what a role can do. */
function PermissionTable({ granted }: { readonly granted: readonly string[] }): JSX.Element {
  const t = useTranslations("ConsoleRoles");
  const tAccess = useTranslations("ConsoleAccess");
  const has = new Set(granted);
  return (
    <div className="overflow-x-auto">
      <table className="text-record w-full border-collapse" data-testid="role-permissions">
        <caption className="text-record text-ink mb-2 text-left font-semibold">
          {t("matrixTitle")}
        </caption>
        <thead>
          <tr className="border-rule text-label text-ink-muted border-b">
            <th scope="col" className="py-2 pr-3 text-left font-medium">
              {t("module")}
            </th>
            {CONSOLE_OPERATIONS.map((op) => (
              <th key={op} scope="col" className="px-2 py-2 text-center font-medium">
                {tAccess(`operations.${op}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CONSOLE_MODULES.map((module) => (
            <tr key={module} className="border-rule border-b last:border-0">
              <th scope="row" className="text-ink py-2 pr-3 text-left font-medium">
                {tAccess(`modules.${module}`)}
              </th>
              {CONSOLE_OPERATIONS.map((op) => {
                const on = has.has(`${module}.${op}`);
                return (
                  <td key={op} className="px-2 py-2 text-center">
                    {on ? (
                      <Check aria-hidden className="text-certified mx-auto size-4" />
                    ) : (
                      <Minus aria-hidden className="text-ink-muted mx-auto size-4" />
                    )}
                    <span className="sr-only">{on ? t("allowed") : t("notAllowed")}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface RoleDraft {
  name: string;
  baseRole: ConsoleRoleBase;
  description: string;
  permissions: ReadonlySet<ConsolePermission>;
  reason: string;
}

function draftOf(row: Row | null): RoleDraft {
  if (!row || row.builtIn || row.module) {
    return {
      name: "",
      baseRole: "admin",
      description: "",
      permissions: new Set(),
      reason: "",
    };
  }
  return {
    name: row.name,
    baseRole: row.baseRole === "coordinator" ? "coordinator" : "admin",
    description: row.description ?? "",
    permissions: new Set(row.permissions),
    reason: "",
  };
}

const sameSet = (a: ReadonlySet<string>, b: readonly string[]): boolean =>
  a.size === b.length && b.every((value) => a.has(value));

/** Add a custom role (row null) or edit one; the base role is fixed once created. */
function RoleFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  readonly open: boolean;
  readonly row: Row | null;
  readonly onClose: () => void;
  readonly onSaved: (name: string, added: boolean) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleRoles");
  const tAccess = useTranslations("ConsoleAccess");
  const tRecords = useTranslations("Records");
  const ids = { name: useId(), base: useId(), description: useId(), reason: useId() };
  const [draft, setDraft] = useState<RoleDraft>(draftOf(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<{ open: boolean; row: Row | null }>({ open: false, row: null });
  if (seen.open !== open || seen.row !== row) {
    setSeen({ open, row });
    setDraft(draftOf(row));
    setError(null);
  }
  const allowed = new Set<string>(BUILT_IN_CONSOLE_PERMISSIONS[draft.baseRole]);
  const toggle = (permission: ConsolePermission) =>
    setDraft((current) => {
      const next = new Set(current.permissions);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return { ...current, permissions: next };
    });

  const save = () => {
    const name = draft.name.trim();
    const permissions = CONSOLE_PERMISSIONS.filter((p) => draft.permissions.has(p));
    setBusy(true);
    setError(null);
    const request = row
      ? requestJson<unknown>(
          "PATCH",
          `/api/admin/console/roles/${row.id}`,
          {
            ...(name !== row.name ? { name } : {}),
            ...(draft.description.trim() !== (row.description ?? "")
              ? { description: draft.description.trim() === "" ? null : draft.description.trim() }
              : {}),
            ...(sameSet(draft.permissions, row.permissions) ? {} : { permissions }),
            reason: draft.reason,
          },
          tRecords("failed"),
        )
      : requestJson<unknown>(
          "POST",
          "/api/admin/console/roles",
          {
            name,
            baseRole: draft.baseRole,
            description: draft.description.trim(),
            permissions,
          },
          tRecords("failed"),
        );
    void request.then((result) => {
      setBusy(false);
      if (result.ok) onSaved(name, row === null);
      else setError(result.message);
    });
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={row ? t("editTitle", { name: row.name }) : t("addTitle")}
      submitLabel={t("save")}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      onSubmit={save}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.name} className="text-record text-ink font-medium">
            {t("name")}
          </label>
          <input
            id={ids.name}
            value={draft.name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setDraft((current) => ({ ...current, name: e.target.value }))}
            className={INPUT}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.base} className="text-record text-ink font-medium">
            {t("baseRole")}
          </label>
          <SelectInput
            id={ids.base}
            value={draft.baseRole}
            disabled={row !== null}
            onChange={(e) => {
              const base = CONSOLE_ROLE_BASES.find((value) => value === e.target.value);
              if (!base) return;
              const keep = new Set<string>(BUILT_IN_CONSOLE_PERMISSIONS[base]);
              setDraft((current) => ({
                ...current,
                baseRole: base,
                permissions: new Set([...current.permissions].filter((p) => keep.has(p))),
              }));
            }}
          >
            {CONSOLE_ROLE_BASES.map((value) => (
              <option key={value} value={value}>
                {t(`bases.${value}`)}
              </option>
            ))}
          </SelectInput>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.description} className="text-record text-ink font-medium">
          {t("description")}
        </label>
        <textarea
          id={ids.description}
          value={draft.description}
          maxLength={200}
          onChange={(e) => setDraft((current) => ({ ...current, description: e.target.value }))}
          className={TEXTAREA}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-record text-ink mb-1 font-medium">{t("matrixTitle")}</legend>
        <p className="text-label text-ink-muted">
          {t("matrixHint", { base: tAccess(`roles.${draft.baseRole}`) })}
        </p>
        <div className="overflow-x-auto">
          <table className="text-record w-full border-collapse">
            <thead>
              <tr className="border-rule text-label text-ink-muted border-b">
                <th scope="col" className="py-2 pr-3 text-left font-medium">
                  {t("module")}
                </th>
                {CONSOLE_OPERATIONS.map((op) => (
                  <th key={op} scope="col" className="px-2 py-2 text-center font-medium">
                    {tAccess(`operations.${op}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CONSOLE_MODULES.map((module) => (
                <tr key={module} className="border-rule border-b last:border-0">
                  <th scope="row" className="text-ink py-1 pr-3 text-left font-medium">
                    {tAccess(`modules.${module}`)}
                  </th>
                  {CONSOLE_OPERATIONS.map((op) => {
                    if (!operationsOf(module).includes(op)) {
                      return <td key={op} className="px-2 py-1" />;
                    }
                    const permission: ConsolePermission = `${module}.${op}`;
                    const enabled = allowed.has(permission);
                    return (
                      <td key={op} className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={draft.permissions.has(permission)}
                          disabled={!enabled}
                          onChange={() => toggle(permission)}
                          aria-label={t("permissionLabel", {
                            module: tAccess(`modules.${module}`),
                            operation: tAccess(`operations.${op}`),
                          })}
                          className="accent-action size-5 align-middle disabled:opacity-40"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>
      {row ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.reason} className="text-record text-ink font-medium">
            {t("reason")}
          </label>
          <input
            id={ids.reason}
            value={draft.reason}
            maxLength={300}
            autoComplete="off"
            onChange={(e) => setDraft((current) => ({ ...current, reason: e.target.value }))}
            className={INPUT}
          />
        </div>
      ) : null}
    </FormDialog>
  );
}

function RoleStateDialog({
  row,
  action,
  onClose,
  onDone,
}: {
  readonly row: Row | null;
  readonly action: "archive" | "restore";
  readonly onClose: () => void;
  readonly onDone: (name: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleRoles");
  const tRecords = useTranslations("Records");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = row?.name ?? "";
  return (
    <ConfirmDialog
      open={row !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t(`${action}Title`, { name })}
      body={action === "archive" ? t("archiveBody") : t("restoreBody")}
      confirmLabel={t(action)}
      tone={action === "restore" ? "safe" : "danger"}
      icon={action === "restore" ? RotateCcw : Archive}
      busyLabel={tRecords("saving")}
      busy={busy}
      error={error}
      reason={{ label: t("reason") }}
      onConfirm={(reason) => {
        if (!row) return;
        setBusy(true);
        setError(null);
        void requestJson<unknown>(
          "POST",
          `/api/admin/console/roles/${row.id}/${action}`,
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
