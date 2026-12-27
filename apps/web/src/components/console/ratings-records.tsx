"use client";

import type { SupportTicket } from "@klikgo/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, postJson } from "@/lib/post-json";
import { StatusPill } from "./records/labels";
import { DetailGrid, RecordDrawer, useToast } from "./records/record-dialogs";
import {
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

type Ticket = Wire<SupportTicket>;
const TABS = ["open", "resolved"] as const;
type Tab = (typeof TABS)[number];
const REFRESH_MS = 15_000;

function useTickets(status: Tab, failed: string) {
  return useQuery({
    queryKey: ["tickets", status],
    queryFn: () => fetchData<Ticket[]>(`/api/admin/tickets?status=${status}`, failed),
    refetchInterval: REFRESH_MS,
  });
}

/**
 * Console "Low ratings" (Phase 14.2f restyle): orders rated 2 stars or less in the person's
 * zones, oldest first (docs/BUSINESS.md §5.3). Closing one needs a note of what was done.
 */
export function RatingsRecords(): JSX.Element {
  const t = useTranslations("ConsoleTools.ratings");
  const tTickets = useTranslations("Retention.tickets");
  const count = useCount();
  const stamp = useStamp();
  const queryClient = useQueryClient();
  const { toast, show } = useToast();

  const open = useTickets("open", tTickets("failed"));
  const resolved = useTickets("resolved", tTickets("failed"));
  const [tab, setTab] = useState<Tab>("open");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = tab === "open" ? open : resolved;
  const filtered = (list.data ?? []).filter((ticket) =>
    matchesQuery(q, [ticket.orderCode, ticket.summary, ticket.comment, ticket.resolution]),
  );
  const slice = pageOf(filtered, page);
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const waitedHours = hoursSince(
    oldest((open.data ?? []).map((ticket) => ticket.createdAt)),
    new Date(),
  );
  const withComment = (open.data ?? []).filter((ticket) => ticket.comment).length;

  const statusPill = (ticket: Ticket): JSX.Element =>
    ticket.status === "resolved" ? (
      <StatusPill tone="certified" label={tTickets("tabs.resolved")} />
    ) : (
      <StatusPill tone="awaiting" label={tTickets("tabs.open")} />
    );
  const orderLink = (ticket: Ticket): JSX.Element => (
    <Link
      href={`/admin/orders/${ticket.orderId}`}
      className="text-link font-mono font-semibold whitespace-nowrap underline underline-offset-2"
      data-ticket={ticket.orderCode}
    >
      {ticket.orderCode}
    </Link>
  );

  const columns: Column<Ticket>[] = [
    { key: "order", header: t("columns.order"), cell: orderLink },
    { key: "summary", header: t("columns.summary"), card: true, cell: (ticket) => ticket.summary },
    {
      key: "comment",
      header: t("columns.comment"),
      card: true,
      cell: (ticket) =>
        ticket.comment ? (
          <span className="line-clamp-2 max-w-xs">“{ticket.comment}”</span>
        ) : (
          <span className="text-ink-muted">{t("noComment")}</span>
        ),
    },
    {
      key: "received",
      header: t("columns.received"),
      card: true,
      cell: (ticket) => <span className="whitespace-nowrap">{stamp(ticket.createdAt)}</span>,
    },
    { key: "status", header: t("columns.status"), cell: statusPill },
  ];

  const close = () => {
    setViewing(null);
    setError(null);
  };
  const resolve = async (ticket: Ticket, note: string): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await postJson<unknown>(
      `/api/admin/tickets/${ticket.id}/resolve`,
      { resolution: note },
      tTickets("failed"),
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    show(t("resolved", { code: ticket.orderCode }));
    void queryClient.invalidateQueries({ queryKey: ["tickets"] });
    close();
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-ratings">
      {toast}
      <RecordHeader title={tTickets("title")} lead={tTickets("lead")} />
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
            label: t("kpi.comments"),
            value: count(withComment),
            note: t("kpi.commentsNote"),
          },
          {
            label: t("kpi.resolved"),
            value: resolved.data ? count(resolved.data.length) : "—",
            note: t("kpi.resolvedNote"),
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
            label: tTickets(`tabs.${id}`),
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
        </Toolbar>
        <RecordState
          pending={list.isPending}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
        />
        {list.data ? (
          <>
            <RecordList
              caption={tTickets("title")}
              columns={columns}
              rows={slice.rows}
              rowKey={(ticket) => ticket.id}
              title={orderLink}
              status={statusPill}
              empty={q ? t("emptyFiltered") : t(`empty.${tab}`)}
              actions={{ name: (ticket) => ticket.orderCode, onView: setViewing }}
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
        title={viewing ? viewing.orderCode : ""}
      >
        {viewing ? (
          <div className="flex flex-col gap-5">
            <DetailGrid
              items={[
                { label: t("columns.order"), value: orderLink(viewing) },
                { label: t("columns.status"), value: statusPill(viewing) },
                { label: t("columns.summary"), value: viewing.summary, wide: true },
                {
                  label: t("columns.comment"),
                  value: viewing.comment ? `“${viewing.comment}”` : t("noComment"),
                  wide: true,
                },
                { label: t("columns.received"), value: stamp(viewing.createdAt) },
                ...(viewing.status === "resolved"
                  ? [
                      { label: t("resolvedAt"), value: stamp(viewing.resolvedAt) },
                      { label: t("whatWasDone"), value: viewing.resolution ?? "—", wide: true },
                    ]
                  : []),
              ]}
            />
            {viewing.status === "open" ? (
              <ResolveForm
                label={tTickets("noteLabel")}
                hint={t("noteHint")}
                submitLabel={tTickets("resolve")}
                busy={busy}
                onSubmit={(note) => resolve(viewing, note)}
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
