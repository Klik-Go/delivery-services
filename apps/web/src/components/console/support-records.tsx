"use client";

import type { SupportInboxEntry } from "@klikgo/core";
import { SUPPORT_TOPICS, type SupportTopic } from "@klikgo/types";
import { Button } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, postJson } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import { DetailGrid, RecordDrawer, useToast } from "./records/record-dialogs";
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
  Toolbar,
  useCount,
  useStamp,
  type Column,
} from "./records/record-kit";
import { ResolveForm } from "./resolve-form";
import { hoursSince, matchesQuery, oldest, pageOf } from "./tool-lists";

type Entry = Wire<SupportInboxEntry>;
const TABS = ["open", "resolved"] as const;
type Tab = (typeof TABS)[number];
const REFRESH_MS = 15_000;

function useInbox(status: Tab, failed: string) {
  return useQuery({
    queryKey: ["support-inbox", status],
    queryFn: () => fetchData<Entry[]>(`/api/admin/support?status=${status}`, failed),
    refetchInterval: REFRESH_MS,
  });
}

/**
 * Console "Support messages" (Phase 14.2f restyle of 14.5): messages customers sent from Get
 * help in the person's zones. Staff answer by text or call outside the app, then close the
 * message with a note of what they did.
 */
export function SupportRecords(): JSX.Element {
  const t = useTranslations("ConsoleTools.support");
  const tInbox = useTranslations("Support.inbox");
  const tTopic = useTranslations("CustomerApp.support.topics");
  const count = useCount();
  const stamp = useStamp();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const open = useInbox("open", tInbox("failed"));
  const resolved = useInbox("resolved", tInbox("failed"));
  const [tab, setTab] = useState<Tab>("open");
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState<SupportTopic | "">("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = tab === "open" ? open : resolved;
  const filtered = (list.data ?? []).filter(
    (entry) =>
      (topic === "" || entry.topic === topic) &&
      matchesQuery(q, [
        entry.code,
        entry.customerName,
        entry.orderCode,
        entry.body,
        tTopic(entry.topic),
      ]),
  );
  const slice = pageOf(filtered, page);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const now = new Date();
  const waitingSince = oldest((open.data ?? []).map((entry) => entry.createdAt));
  const waitedHours = hoursSince(waitingSince, now);
  const sheetProblems = [...(open.data ?? []), ...(resolved.data ?? [])].filter(
    (entry) => entry.sheetCopy === "failed",
  ).length;

  const statusPill = (entry: Entry): JSX.Element =>
    entry.status === "resolved" ? (
      <StatusPill tone="certified" label={tInbox("tabs.resolved")} />
    ) : (
      <StatusPill tone="awaiting" label={tInbox("tabs.open")} />
    );
  const sheetPill = (entry: Entry): JSX.Element => (
    <StatusPill
      tone={
        entry.sheetCopy === "failed" ? "seal" : entry.sheetCopy === "copied" ? "certified" : "muted"
      }
      label={tInbox(`sheet.${entry.sheetCopy}`)}
    />
  );
  const orderLink = (entry: Entry): JSX.Element =>
    entry.orderId && entry.orderCode ? (
      <Link
        href={`/admin/orders/${entry.orderId}`}
        className="text-link font-mono font-semibold whitespace-nowrap underline underline-offset-2"
      >
        {entry.orderCode}
      </Link>
    ) : (
      <span className="text-ink-muted">{t("noOrder")}</span>
    );

  const columns: Column<Entry>[] = [
    {
      key: "code",
      header: t("columns.reference"),
      cell: (entry) => (
        <span className="font-mono font-semibold whitespace-nowrap" data-support={entry.code}>
          {entry.code}
        </span>
      ),
    },
    { key: "topic", header: t("columns.topic"), cell: (entry) => tTopic(entry.topic) },
    {
      key: "customer",
      header: t("columns.customer"),
      card: true,
      cell: (entry) => entry.customerName ?? tInbox("noName"),
    },
    { key: "order", header: t("columns.order"), card: true, cell: orderLink },
    {
      key: "received",
      header: t("columns.received"),
      card: true,
      cell: (entry) => <span className="whitespace-nowrap">{stamp(entry.createdAt)}</span>,
    },
    { key: "sheet", header: t("columns.sheet"), card: true, cell: sheetPill },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  const act = async (path: string, body: unknown, done: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const result = await postJson<unknown>(path, body, tInbox("failed"));
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    show(done);
    void queryClient.invalidateQueries({ queryKey: ["support-inbox"] });
    return true;
  };
  const close = () => {
    setViewing(null);
    setError(null);
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-support">
      {toast}
      <RecordHeader title={tInbox("title")} lead={tInbox("lead")} />
      <KpiGrid
        label={t("kpis")}
        items={[
          {
            label: t("kpi.open"),
            value: open.data ? count(open.data.length) : "—",
            note: open.data?.length ? t("kpi.openNote") : t("kpi.allClear"),
            tone: open.data?.length ? "bad" : "good",
          },
          {
            label: t("kpi.waiting"),
            value: waitedHours === null ? "—" : t("hours", { hours: waitedHours }),
            note: t("kpi.waitingNote"),
          },
          {
            label: t("kpi.resolved"),
            value: resolved.data ? count(resolved.data.length) : "—",
            note: t("kpi.resolvedNote"),
          },
          {
            label: t("kpi.sheet"),
            value: count(sheetProblems),
            note: sheetProblems > 0 ? t("kpi.sheetBad") : t("kpi.sheetNote"),
            tone: sheetProblems > 0 ? "bad" : "neutral",
          },
        ]}
      />
      <RecordPanel busy={list.isFetching && !list.isPending}>
        <RecordTabs
          label={t("tabsLabel")}
          current={tab}
          onSelect={(id) => filter(() => setTab(id))}
          tabs={TABS.map((id) => ({
            id,
            label: tInbox(`tabs.${id}`),
            count: (id === "open" ? open : resolved).data?.length,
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
            label={t("columns.topic")}
            value={topic}
            onChange={(value) =>
              filter(() => setTopic(SUPPORT_TOPICS.find((option) => option === value) ?? ""))
            }
            options={[
              { value: "", label: t("allTopics") },
              ...SUPPORT_TOPICS.map((value) => ({ value, label: tTopic(value) })),
            ]}
          />
        </Toolbar>
        <RecordState
          pending={list.isPending}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
        />
        {list.data ? (
          <>
            <RecordList
              caption={tInbox("title")}
              columns={columns}
              rows={slice.rows}
              rowKey={(entry) => entry.id}
              title={(entry) => (
                <span className="flex flex-col">
                  <span>{tTopic(entry.topic)}</span>
                  <span className="text-label text-ink-muted font-mono">{entry.code}</span>
                </span>
              )}
              status={statusPill}
              empty={q || topic ? t("emptyFiltered") : tInbox(`empty.${tab}`)}
              actions={{ name: (entry) => entry.code, onView: setViewing }}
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

      <RecordDrawer
        open={viewing !== null}
        onClose={close}
        eyebrow={t("details")}
        title={viewing ? `${tTopic(viewing.topic)} · ${viewing.code}` : ""}
        footer={
          viewing?.sheetCopy === "failed" ? (
            <Button
              variant="secondary"
              className={DESK}
              disabled={busy}
              onClick={() =>
                void act(`/api/admin/support/${viewing.id}/copy-again`, {}, t("copied"))
              }
            >
              <Copy aria-hidden className="size-4" />
              {tInbox("copyAgain")}
            </Button>
          ) : undefined
        }
      >
        {viewing ? (
          <div className="flex flex-col gap-5" data-support-drawer={viewing.code}>
            <DetailGrid
              items={[
                { label: t("columns.received"), value: stamp(viewing.createdAt) },
                { label: t("columns.status"), value: statusPill(viewing) },
                {
                  label: t("columns.customer"),
                  value: viewing.customerName ?? tInbox("noName"),
                },
                {
                  label: t("phone"),
                  value: viewing.customerPhone ? (
                    <a
                      href={`tel:${viewing.customerPhone}`}
                      className="text-link font-mono underline underline-offset-2"
                    >
                      {viewing.customerPhone}
                    </a>
                  ) : (
                    "—"
                  ),
                },
                { label: t("columns.order"), value: orderLink(viewing) },
                { label: t("columns.sheet"), value: sheetPill(viewing) },
                {
                  label: t("message"),
                  value: <span className="font-normal whitespace-pre-line">{viewing.body}</span>,
                  wide: true,
                },
                ...(viewing.status === "resolved"
                  ? [
                      {
                        label: t("whatWasDone"),
                        value: viewing.resolution ?? "—",
                        wide: true,
                      },
                      {
                        label: t("resolvedAt"),
                        value: stamp(viewing.resolvedAt),
                      },
                    ]
                  : []),
              ]}
            />
            {viewing.status === "open" ? (
              <ResolveForm
                label={tInbox("noteLabel")}
                hint={t("noteHint")}
                submitLabel={tInbox("resolve")}
                busy={busy}
                onSubmit={async (note) => {
                  const ok = await act(
                    `/api/admin/support/${viewing.id}/resolve`,
                    { resolution: note },
                    t("resolved", { code: viewing.code }),
                  );
                  if (ok) close();
                }}
              />
            ) : (
              <p className="text-record text-certified inline-flex items-center gap-2 font-semibold">
                <Check aria-hidden className="size-4" />
                {t("doneNote")}
              </p>
            )}
            {error ? (
              <p role="alert" className="text-record text-seal">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </RecordDrawer>
    </div>
  );
}
