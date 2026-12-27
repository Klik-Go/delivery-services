"use client";

import type { InviteSummary } from "@klikgo/core";
import { Button, cn } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, postJson } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import { FormDialog, useToast } from "./records/record-dialogs";
import {
  DESK,
  FilterSelect,
  KpiGrid,
  PANEL,
  Pagination,
  RecordHeader,
  RecordList,
  RecordPanel,
  RecordState,
  RecordTabs,
  SearchBox,
  Toolbar,
  localeTag,
  useCount,
  type Column,
} from "./records/record-kit";
import { ToolField } from "./tool-fields";
import {
  INVITE_STATES,
  batchesOf,
  inviteCounts,
  inviteState,
  matchesQuery,
  pageOf,
  shareBps,
  type InviteState,
} from "./tool-lists";

type Summary = Wire<InviteSummary>;
type Invite = Summary["invites"][number];
type Tab = "all" | InviteState;
const TABS: readonly Tab[] = ["all", ...INVITE_STATES];

const STATE_TONE: Record<InviteState, "action" | "awaiting" | "certified" | "muted"> = {
  open: "muted",
  sent: "action",
  used: "certified",
  expired: "awaiting",
};

/** "7" → { expiresInDays: 7 }; blank → no expiry. */
function expiryOf(days: string): { expiresInDays?: number } {
  return days.trim() ? { expiresInDays: Number(days) } : {};
}

/**
 * Console "Invites" (Phase 14.2f restyle of the pilot invites page): code batches for the
 * invite-only pilot, texting codes to the waitlist, and which codes were used. Admins only.
 */
export function InvitesRecords(): JSX.Element {
  const t = useTranslations("ConsoleTools.invites");
  const tPilot = useTranslations("Pilot.invites");
  const tRecords = useTranslations("Records");
  const locale = useLocale();
  const count = useCount();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();
  const summary = useQuery({
    queryKey: ["pilot-invites"],
    queryFn: () => fetchData<Summary>("/api/admin/pilot-invites", tPilot("failed")),
  });

  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<"batch" | "waitlist" | null>(null);
  const [batch, setBatch] = useState("");
  const [howMany, setHowMany] = useState("20");
  const [expires, setExpires] = useState("");
  const [waitCount, setWaitCount] = useState("10");
  const [created, setCreated] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const invites = summary.data?.invites ?? [];
  const counts = inviteCounts(invites, now);
  const filtered = invites.filter(
    (invite) =>
      (tab === "all" || inviteState(invite, now) === tab) &&
      (batchFilter === "" || invite.batch === batchFilter) &&
      matchesQuery(q, [invite.code, invite.batch]),
  );
  const slice = pageOf(filtered, page);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const date = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
  });
  const day = (iso: string | null): string => (iso ? date.format(new Date(iso)) : "—");
  const used = shareBps(summary.data?.redeemed ?? 0, summary.data?.total ?? 0);

  const statePill = (invite: Invite): JSX.Element => {
    const state = inviteState(invite, now);
    return <StatusPill tone={STATE_TONE[state]} label={t(`states.${state}`)} />;
  };
  const when = (invite: Invite): string => {
    const state = inviteState(invite, now);
    if (state === "used") return tPilot("statusUsed", { date: day(invite.redeemedAt) });
    if (state === "sent") return tPilot("statusSent", { date: day(invite.sentAt) });
    if (state === "expired") return t("expiredOn", { date: day(invite.expiresAt) });
    return invite.expiresAt ? t("expiresOn", { date: day(invite.expiresAt) }) : t("noExpiry");
  };

  const columns: Column<Invite>[] = [
    {
      key: "code",
      header: t("columns.code"),
      cell: (invite) => (
        <span className="font-mono font-semibold whitespace-nowrap">{invite.code}</span>
      ),
    },
    { key: "batch", header: t("columns.batch"), card: true, cell: (invite) => invite.batch },
    {
      key: "source",
      header: t("columns.source"),
      card: true,
      cell: (invite) => (invite.fromWaitlist ? t("fromWaitlist") : t("fromBatch")),
    },
    {
      key: "created",
      header: t("columns.created"),
      card: true,
      cell: (invite) => <span className="whitespace-nowrap">{day(invite.createdAt)}</span>,
    },
    { key: "when", header: t("columns.when"), card: true, cell: when },
    { key: "state", header: t("columns.state"), cell: statePill },
  ];

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["pilot-invites"] });
  const closeDialog = () => {
    setDialog(null);
    setError(null);
  };
  const createBatch = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ codes: string[] }>(
      "/api/admin/pilot-invites",
      { batch: batch.trim(), count: Number(howMany), ...expiryOf(expires) },
      tPilot("failed"),
    );
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setCreated(result.data.codes);
    show(t("createdToast", { count: result.data.codes.length }));
    setBatch("");
    closeDialog();
    refresh();
  };
  const inviteWaitlist = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ invited: number; notSent: number }>(
      "/api/admin/pilot-invites/waitlist",
      { count: Number(waitCount), ...expiryOf(expires) },
      tPilot("failed"),
    );
    setBusy(false);
    if (!result.ok) return setError(result.message);
    show(tPilot("invited", result.data));
    closeDialog();
    refresh();
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-invites">
      {toast}
      <RecordHeader
        title={tPilot("title")}
        lead={tPilot("lead")}
        createLabel={tPilot("create")}
        onCreate={() => setDialog("batch")}
        extra={
          <Button
            variant="secondary"
            className={cn(DESK, "max-lg:flex-1")}
            onClick={() => setDialog("waitlist")}
          >
            <Send aria-hidden className="size-[18px]" />
            {tPilot("waitlistTitle")}
          </Button>
        }
      />
      {summary.data ? (
        <KpiGrid
          label={t("kpis")}
          items={[
            {
              label: t("kpi.total"),
              value: count(summary.data.total),
              note: t("kpi.batches", { count: batchesOf(invites).length }),
            },
            {
              label: t("kpi.used"),
              value: count(summary.data.redeemed),
              note:
                used === null
                  ? t("kpi.usedNone")
                  : t("kpi.usedShare", { share: (used / 100).toFixed(1) }),
              tone: summary.data.redeemed > 0 ? "good" : "neutral",
            },
            { label: t("kpi.sent"), value: count(counts.sent), note: t("kpi.sentNote") },
            {
              label: t("kpi.open"),
              value: count(counts.open),
              note: counts.expired > 0 ? t("kpi.expired", { count: counts.expired }) : undefined,
              tone: counts.expired > 0 ? "bad" : "neutral",
            },
          ]}
        />
      ) : null}
      {summary.data ? (
        <p className="sr-only" data-testid="invite-usage">
          {tPilot("usage", { redeemed: summary.data.redeemed, total: summary.data.total })}
        </p>
      ) : null}

      {created.length > 0 ? (
        <section
          aria-labelledby="new-codes-heading"
          className={cn(PANEL, "border-aura-ring flex flex-col gap-3 p-4")}
          data-testid="new-codes"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="new-codes-heading" className="font-heading text-title text-ink font-bold">
              {tPilot("created")}
            </h2>
            <Button
              variant="secondary"
              className={DESK}
              onClick={() => {
                void navigator.clipboard.writeText(created.join("\n"));
                show(t("copied"));
              }}
            >
              <Copy aria-hidden className="size-4" />
              {tPilot("copy")}
            </Button>
          </div>
          <p className="text-record text-ink font-mono break-words" data-codes>
            {created.join("  ")}
          </p>
        </section>
      ) : null}

      <RecordPanel busy={summary.isFetching && !summary.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={TABS.map((id) => ({
            id,
            label: t(`tabs.${id}`),
            count: summary.data ? (id === "all" ? invites.length : counts[id]) : undefined,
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
            label={t("columns.batch")}
            value={batchFilter}
            onChange={(value) => filter(() => setBatchFilter(value))}
            options={[
              { value: "", label: t("allBatches") },
              ...batchesOf(invites).map((name) => ({ value: name, label: name })),
            ]}
          />
        </Toolbar>
        <RecordState
          pending={summary.isPending}
          error={summary.isError ? summary.error : null}
          onRetry={() => void summary.refetch()}
        />
        {summary.data ? (
          <>
            <RecordList
              caption={tPilot("listTitle")}
              columns={columns}
              rows={slice.rows}
              rowKey={(invite) => invite.code}
              title={(invite) => <span className="font-mono">{invite.code}</span>}
              status={statePill}
              empty={
                invites.length === 0
                  ? tPilot("empty")
                  : q || batchFilter
                    ? t("emptyFiltered")
                    : t("emptyTab")
              }
            />
            <Pagination
              page={slice.page}
              pageSize={slice.pageSize}
              total={slice.total}
              noun={t("noun")}
              onPage={setPage}
            />
          </>
        ) : null}
      </RecordPanel>

      <FormDialog
        open={dialog === "batch"}
        onClose={closeDialog}
        title={tPilot("batchTitle")}
        submitLabel={tPilot("create")}
        busyLabel={tRecords("saving")}
        busy={busy}
        error={error}
        onSubmit={() => {
          if (!batch.trim()) return setError(t("batchRequired"));
          void createBatch();
        }}
      >
        <ToolField
          label={tPilot("batch")}
          value={batch}
          onValue={setBatch}
          maxLength={60}
          required
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ToolField
            label={tPilot("count")}
            value={howMany}
            onValue={setHowMany}
            inputMode="numeric"
            hint={t("countHint")}
          />
          <ToolField
            label={tPilot("expires")}
            value={expires}
            onValue={setExpires}
            inputMode="numeric"
            hint={t("expiresHint")}
          />
        </div>
      </FormDialog>

      <FormDialog
        open={dialog === "waitlist"}
        onClose={closeDialog}
        title={tPilot("waitlistTitle")}
        submitLabel={tPilot("invite")}
        busyLabel={t("sending")}
        busy={busy}
        error={error}
        onSubmit={() => void inviteWaitlist()}
      >
        <p className="text-body text-ink-muted">{tPilot("waitlistLead")}</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ToolField
            label={tPilot("waitlistCount")}
            value={waitCount}
            onValue={setWaitCount}
            inputMode="numeric"
          />
          <ToolField
            label={tPilot("expires")}
            value={expires}
            onValue={setExpires}
            inputMode="numeric"
            hint={t("expiresHint")}
          />
        </div>
      </FormDialog>
    </div>
  );
}
