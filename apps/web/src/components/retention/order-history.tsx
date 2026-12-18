"use client";

import { formatPeso, type HistoryOrder } from "@klikgo/core";
import { Button, cn, Skeleton } from "@klikgo/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CloudAlert, ReceiptText, Star } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { Chip, Initials } from "@/components/customer/chips";
import { StatePanel } from "@/components/customer/states";
import { fetchData } from "@/lib/post-json";
import { ReorderButton } from "./reorder-button";

const PAGE = 20;
const LIVE = new Set(["awaiting_payment", "placed", "accepted", "preparing", "ready", "picked_up"]);
const FILTERS = ["all", "delivered", "cancelled"] as const;
type Filter = (typeof FILTERS)[number];

function matches(filter: Filter, status: string): boolean {
  if (filter === "all") return true;
  if (filter === "delivered") return status === "delivered";
  return status === "cancelled" || status === "rejected";
}

/**
 * The customer's orders (canvas: Orders): what is in progress with Track, then past orders with
 * filter chips, Rate and Order again (docs/BUSINESS.md §9.2.1). Newest first, 20 at a time.
 */
export function OrderHistory(): JSX.Element {
  const t = useTranslations("Retention.history");
  const tApp = useTranslations("CustomerApp.orders");
  const tStatus = useTranslations("Customer.order.status");
  const locale = useLocale();
  const [filter, setFilter] = useState<Filter>("all");
  const orders = useInfiniteQuery({
    queryKey: ["order-history"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      fetchData<Wire<HistoryOrder>[]>(
        pageParam ? `/api/orders?before=${encodeURIComponent(pageParam)}` : "/api/orders",
        t("failed"),
      ),
    getNextPageParam: (last) => (last.length < PAGE ? null : (last.at(-1)?.createdAt ?? null)),
  });
  const date = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  if (orders.isPending)
    return (
      <div className="flex flex-col gap-3" aria-busy aria-label={t("loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-full" rounded="panel" />
        ))}
      </div>
    );
  if (orders.isError)
    return (
      <StatePanel
        icon={<CloudAlert />}
        tone="seal"
        title={t("failed")}
        lead={tApp("failedLead")}
        testId="orders-error"
        action={<Button onClick={() => void orders.refetch()}>{tApp("retry")}</Button>}
      />
    );
  const list = orders.data.pages.flat();
  if (list.length === 0)
    return (
      <StatePanel
        icon={<ReceiptText />}
        title={tApp("emptyTitle")}
        lead={tApp("emptyLead")}
        testId="orders-empty"
        action={
          <Button asChild>
            <Link href="/">{tApp("browse")}</Link>
          </Button>
        }
      />
    );

  const live = list.filter((o) => LIVE.has(o.status));
  const past = list.filter((o) => !LIVE.has(o.status) && matches(filter, o.status));
  const hasPast = list.some((o) => !LIVE.has(o.status));

  return (
    <div className="flex flex-col gap-6">
      {live.length > 0 ? (
        <section aria-labelledby="orders-live" className="flex flex-col gap-3">
          <h2 id="orders-live" className="text-label text-ink-muted">
            {tApp("inProgress")}
          </h2>
          <ul className="flex flex-col gap-3" data-testid="orders-live">
            {live.map((order) => (
              <li
                key={order.id}
                className="bg-sheet border-aura-ring rounded-panel shadow-aura flex items-center gap-3 border p-3"
                data-order={order.code}
              >
                <Initials name={order.merchantName} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-ink truncate font-semibold">
                    {order.merchantName}
                  </span>
                  <span className="text-record text-ink-muted font-mono">
                    {order.code} · {formatPeso(order.totalCentavos)}
                  </span>
                  <span className="text-record text-aura-strong inline-flex items-center gap-1.5 font-semibold">
                    <span aria-hidden className="bg-aura animate-live-pulse size-2 rounded-full" />
                    {tStatus(order.status)}
                  </span>
                </div>
                <Button asChild size="sm" className="min-h-tap shrink-0">
                  <Link href={`/orders/${order.id}`}>{tApp("track")}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hasPast ? (
        <section aria-labelledby="orders-past" className="flex flex-col gap-3">
          <h2 id="orders-past" className="text-label text-ink-muted">
            {tApp("past")}
          </h2>
          <div
            role="radiogroup"
            aria-label={tApp("filter")}
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {FILTERS.map((f) => (
              <Chip
                key={f}
                selected={filter === f}
                onClick={() => setFilter(f)}
                testId={`orders-filter-${f}`}
              >
                {tApp(`filters.${f}`)}
              </Chip>
            ))}
          </div>
          {past.length === 0 ? (
            <p className="text-record text-ink-muted py-4 text-center" data-testid="orders-none">
              {tApp("noneForFilter")}
            </p>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="order-history">
              {past.map((order) => {
                const toRate =
                  order.status === "delivered" &&
                  (!order.rated.includes("merchant") ||
                    (order.hasRider && !order.rated.includes("rider")));
                const rated = order.status === "delivered" && !toRate;
                const ended = order.status === "cancelled" || order.status === "rejected";
                return (
                  <li
                    key={order.id}
                    className="bg-sheet border-rule rounded-panel shadow-panel flex flex-col gap-3 border p-3"
                    data-order={order.code}
                  >
                    <div className="flex items-start gap-3">
                      <Initials name={order.merchantName} />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <Link
                          href={`/orders/${order.id}`}
                          className="text-body text-ink truncate font-semibold hover:underline"
                        >
                          {order.merchantName}
                        </Link>
                        <span className="text-record text-ink-muted">
                          {date.format(new Date(order.createdAt))} · {order.code}
                        </span>
                        <span className="text-record text-ink line-clamp-2">
                          {order.itemsSummary}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-body text-ink font-mono font-semibold tabular-nums">
                          {formatPeso(order.totalCentavos)}
                        </span>
                        <span
                          className={cn(
                            "text-label rounded-full px-2 py-0.5 font-semibold",
                            ended ? "bg-seal-wash text-seal" : "bg-certified-wash text-certified",
                          )}
                        >
                          {tStatus(order.status)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {toRate ? (
                        <Button asChild variant="secondary" size="sm" className="min-h-tap">
                          <Link href={`/orders/${order.id}`}>
                            <Star aria-hidden className="size-4" />
                            {t("rate")}
                          </Link>
                        </Button>
                      ) : rated ? (
                        <span className="text-record text-ink-muted inline-flex items-center gap-1">
                          <Star aria-hidden className="text-awaiting size-4 fill-current" />
                          {tApp("rated")}
                        </span>
                      ) : (
                        <Link
                          href={`/orders/${order.id}`}
                          className="text-link text-record min-h-tap inline-flex items-center font-semibold"
                        >
                          {t("details")}
                        </Link>
                      )}
                      {order.status === "delivered" || ended ? (
                        <ReorderButton
                          orderId={order.id}
                          merchantName={order.merchantName}
                          variant="secondary"
                        />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {orders.hasNextPage ? (
        <Button
          variant="secondary"
          disabled={orders.isFetchingNextPage}
          onClick={() => void orders.fetchNextPage()}
        >
          {t("more")}
        </Button>
      ) : null}
    </div>
  );
}
