"use client";

import { formatPeso, type ConsoleOverview, type AttentionKind } from "@klikgo/core";
import { Button, CountUp, MagicRings, cn } from "@klikgo/ui";
import {
  Bike,
  ChevronRight,
  Download,
  Map,
  ShoppingBag,
  Store,
  TicketPercent,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { JSX, ReactNode } from "react";
import type { Wire } from "@/components/admin/wire";
import { bars, sparklinePoints, stack } from "./chart-geometry";
import { useConsoleOverview } from "./overview-query";

type Overview = Wire<ConsoleOverview>;

const PANEL = "rounded-panel border-rule bg-sheet min-w-0 border";
const LINK = "text-body text-link inline-flex items-center gap-1 font-semibold hover:underline";
/** Desk-sized buttons from lg up, phone-sized below. */
const DESK = "lg:h-control lg:min-h-control";

function localeTag(locale: string): string {
  return locale === "fil" ? "fil-PH" : "en-PH";
}

function signed(value: number, digits: number, locale: string): string {
  return new Intl.NumberFormat(localeTag(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: "exceptZero",
  }).format(value);
}

/** 24-hour clock label for an hour of the day ("12:00"), as on the canvas. */
function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/**
 * The console's home (admin canvas "Dashboard overview", desktop and phone): a hero with the
 * greeting and live counts, four KPI cards against the same weekday last week, orders by hour,
 * rider supply by area, the newest live orders and what needs attention. Refreshes every 10 s.
 */
export function ConsoleOverviewView({
  initial,
  isAdmin,
}: {
  readonly initial: Overview | null;
  readonly isAdmin: boolean;
}): JSX.Element {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const query = useConsoleOverview(t("failed"), initial ?? undefined);

  if (query.isPending) {
    return (
      <p role="status" className="text-body text-ink-muted">
        {t("loading")}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className={cn(PANEL, "flex flex-col items-start gap-3 p-5")}>
        <p className="text-body text-ink">{t("failed")}</p>
        <Button variant="secondary" className={DESK} onClick={() => void query.refetch()}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  const o = query.data;
  const checkedAt = new Date(o.checkedAt);
  const weekday = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    weekday: "long",
  }).format(checkedAt);

  return (
    <div className="flex flex-col gap-4 lg:gap-6" data-testid="console-overview">
      <Hero o={o} isAdmin={isAdmin} />
      <section aria-label={t("title")} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <KpiCard
          label={t("gross")}
          value={<CountUp value={o.gross.value} format={formatPeso} />}
          note={deltaNote(o.gross.changeBps)}
          trend={o.gross.trend}
          tone={toneOf(o.gross.changeBps, true)}
        />
        <KpiCard
          label={t("orders")}
          value={<CountUp value={o.orders.value} />}
          note={deltaNote(o.orders.changeBps)}
          trend={o.orders.trend}
          tone={toneOf(o.orders.changeBps, true)}
        />
        <KpiCard
          label={t("delivery")}
          value={
            o.deliveryMinutes.value === null
              ? "—"
              : t("minutes", { count: o.deliveryMinutes.value })
          }
          note={deliveryNote()}
          tone={
            o.deliveryMinutes.vsTarget === null
              ? "neutral"
              : o.deliveryMinutes.vsTarget > 0
                ? "bad"
                : "good"
          }
        />
        <KpiCard
          label={t("cancellation")}
          value={o.cancellation.bps === null ? "—" : percent(o.cancellation.bps)}
          note={
            o.cancellation.changeBps === null
              ? t("noBaseline", { weekday })
              : t("points", { change: signed(o.cancellation.changeBps / 100, 1, locale) })
          }
          tone={toneOf(o.cancellation.changeBps, false)}
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <OrdersByHour o={o} isAdmin={isAdmin} />
        <Fleet o={o} />
      </div>
      <LiveOrders o={o} />
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Attention o={o} />
      </div>
      <p className="text-label text-ink-muted" aria-live="polite">
        {t("updated", {
          time: new Intl.DateTimeFormat(localeTag(locale), {
            timeZone: "Asia/Manila",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          }).format(checkedAt),
        })}
      </p>
    </div>
  );

  function percent(bps: number): string {
    return new Intl.NumberFormat(localeTag(locale), {
      style: "percent",
      maximumFractionDigits: 1,
      minimumFractionDigits: 1,
    }).format(bps / 10_000);
  }

  function deltaNote(changeBps: number | null): string {
    if (changeBps === null) return t("noBaseline", { weekday });
    return t("vsLast", {
      change: `${signed(changeBps / 100, 1, locale)}%`,
      weekday,
    });
  }

  function deliveryNote(): string {
    const { vsTarget, target } = o.deliveryMinutes;
    if (vsTarget === null) return t("noDeliveries");
    if (vsTarget > 0) return t("slower", { count: vsTarget });
    if (vsTarget < 0) return t("faster", { count: -vsTarget });
    return t("onTarget", { target });
  }
}

type Tone = "good" | "bad" | "neutral";

/** Up is good for sales and orders, bad for cancellations. */
function toneOf(changeBps: number | null, upIsGood: boolean): Tone {
  if (changeBps === null || changeBps === 0) return "neutral";
  return changeBps > 0 === upIsGood ? "good" : "bad";
}

const TONE_TEXT: Record<Tone, string> = {
  good: "text-certified",
  bad: "text-awaiting",
  neutral: "text-ink-muted",
};
const TONE_STROKE: Record<Tone, string> = {
  good: "stroke-chart-purple",
  bad: "stroke-awaiting",
  neutral: "stroke-chart-sky",
};

function Hero({ o, isAdmin }: { readonly o: Overview; readonly isAdmin: boolean }): JSX.Element {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "Asia/Manila",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(o.checkedAt));
  const apps = o.attention.find((item) => item.kind === "merchant_applications")?.count ?? 0;
  const docs = o.attention.find((item) => item.kind === "rider_documents")?.count ?? 0;
  const summary = [
    t("running"),
    apps > 0 ? t("applicationsWaiting", { count: apps }) : null,
    docs > 0 ? t("documentsWaiting", { count: docs }) : null,
    apps === 0 && docs === 0 && o.attention.length === 0 ? t("calm") : null,
  ]
    .filter(Boolean)
    .join(" ");
  const counts = [
    { label: t("liveOrders"), value: o.liveOrders },
    { label: t("ridersOnline"), value: o.ridersOnline },
    { label: t("merchantsOpen"), value: o.merchantsOpen },
  ];
  return (
    <section
      aria-labelledby="overview-welcome"
      className={cn(PANEL, "relative isolate overflow-hidden px-5 py-6 lg:px-10 lg:py-10")}
    >
      {/* The rings sit to the right of the text, never behind it. */}
      <div className="absolute inset-y-0 right-0 -z-10 hidden w-2/5 sm:block">
        <MagicRings
          ringCount={7}
          motion="ripple"
          glow={1}
          baseRadius={0.22}
          radiusStep={0.09}
          parallax={0.05}
          hoverScale={1.2}
        />
      </div>
      <div className="flex flex-col gap-3 sm:max-w-[60%]">
        <p className="text-label text-aura font-semibold tracking-wider uppercase">{date}</p>
        <h1
          id="overview-welcome"
          className="font-heading text-ink text-[length:var(--text-document)] leading-tight font-bold tracking-tight lg:text-[length:var(--text-issue)]"
        >
          {o.name ? t("welcome", { name: o.name.split(/\s+/)[0] ?? o.name }) : t("welcomeAnon")}
        </h1>
        <p className="text-lede text-ink-muted max-w-prose">{summary}</p>
        <div className="flex flex-wrap gap-2 max-sm:order-last">
          <Button asChild className={cn(DESK, "max-sm:w-full")}>
            <Link href="/admin/orders">
              <ShoppingBag aria-hidden className="size-[18px]" />
              {t("viewLive")}
            </Link>
          </Button>
          {isAdmin ? (
            <Button asChild variant="secondary" className={cn(DESK, "max-sm:hidden")}>
              <Link href="/admin/kpis">
                <Download aria-hidden className="size-[18px]" />
                {t("report")}
              </Link>
            </Button>
          ) : null}
        </div>
        <dl className="mt-2 grid grid-cols-3 gap-2 sm:flex sm:gap-8">
          {counts.map((count) => (
            <div
              key={count.label}
              className="max-sm:border-rule max-sm:rounded-control flex flex-col-reverse max-sm:border max-sm:p-3"
            >
              <dt className="text-label text-ink-muted">{count.label}</dt>
              <dd className="font-heading text-document text-ink font-bold tabular-nums">
                <CountUp value={count.value} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function KpiCard({
  label,
  value,
  note,
  trend,
  tone,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly note: string;
  readonly trend?: readonly number[];
  readonly tone: Tone;
}): JSX.Element {
  return (
    <div className={cn(PANEL, "flex min-w-0 flex-col gap-1 p-4 lg:p-5")}>
      <p className="text-body text-ink-muted">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <p className="font-heading text-ink shrink-0 text-[length:var(--text-title)] leading-tight font-bold whitespace-nowrap tabular-nums lg:text-[length:var(--text-document)]">
          {value}
        </p>
        {trend && trend.length > 1 ? (
          <svg
            aria-hidden
            viewBox="0 0 84 28"
            preserveAspectRatio="none"
            className="hidden h-7 max-w-21 min-w-8 flex-1 overflow-visible sm:block"
          >
            <polyline
              points={sparklinePoints(trend, 84, 28)}
              fill="none"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className={TONE_STROKE[tone]}
            />
          </svg>
        ) : null}
      </div>
      <p className={cn("text-label font-semibold", TONE_TEXT[tone])}>{note}</p>
    </div>
  );
}

function PanelHeader({
  title,
  lead,
  link,
}: {
  readonly title: string;
  readonly lead: string;
  readonly link?: { readonly href: string; readonly label: string } | undefined;
}): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-heading text-title text-ink font-bold">{title}</h2>
        <p className="text-body text-ink-muted">{lead}</p>
      </div>
      {link ? (
        <Link href={link.href} className={LINK}>
          {link.label}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

function OrdersByHour({
  o,
  isAdmin,
}: {
  readonly o: Overview;
  readonly isAdmin: boolean;
}): JSX.Element {
  const t = useTranslations("Overview");
  const drawn = bars(o.ordersByHour, 480, 160, 4);
  const peak = (p: Overview["lunchPeak"]): string =>
    p ? t("peak", { count: p.orders, hour: hourLabel(p.hour) }) : t("noPeak");
  return (
    <section aria-labelledby="overview-by-hour" className={cn(PANEL, "flex flex-col gap-4 p-5")}>
      <div id="overview-by-hour">
        <PanelHeader title={t("byHour")} lead={isAdmin ? t("byHourAll") : t("byHourMine")} />
      </div>
      <figure className="flex flex-col gap-1">
        <svg
          role="img"
          aria-label={t("hourSummary")}
          viewBox="0 0 480 160"
          preserveAspectRatio="none"
          className="h-40 w-full"
        >
          {[40, 80, 120].map((y) => (
            <line key={y} x1="0" x2="480" y1={y} y2={y} strokeWidth="1" className="stroke-rule" />
          ))}
          {drawn.map((bar, hour) => (
            <rect
              key={hour}
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx="2"
              className={o.ordersByHour[hour] ? "fill-chart-purple" : "fill-rule-strong"}
            >
              <title>{`${hourLabel(hour)} · ${String(o.ordersByHour[hour] ?? 0)}`}</title>
            </rect>
          ))}
        </svg>
        <div aria-hidden className="text-mark text-ink-muted grid grid-cols-8 font-mono">
          {[0, 3, 6, 9, 12, 15, 18, 21].map((hour) => (
            <span key={hour}>{String(hour).padStart(2, "0")}</span>
          ))}
        </div>
        <figcaption className="text-label text-ink-muted mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1">
          <span>
            {t("lunchPeak")} <strong className="text-ink">{peak(o.lunchPeak)}</strong>
          </span>
          <span>
            {t("dinnerPeak")} <strong className="text-ink">{peak(o.dinnerPeak)}</strong>
          </span>
        </figcaption>
      </figure>
    </section>
  );
}

function Fleet({ o }: { readonly o: Overview }): JSX.Element {
  const t = useTranslations("Overview");
  const { onDelivery, waiting, offline, total } = o.fleet;
  const [a = 0, b = 0, c = 0] = stack([onDelivery, waiting, offline], 100);
  const parts = [
    { key: "onDelivery", value: onDelivery, dot: "bg-chart-purple", fill: "fill-chart-purple" },
    { key: "waiting", value: waiting, dot: "bg-chart-sky", fill: "fill-chart-sky" },
    { key: "offline", value: offline, dot: "bg-rule-strong", fill: "fill-rule-strong" },
  ] as const;
  const busiest = Math.max(1, ...o.fleet.zones.map((zone) => zone.ordersPerRider ?? 0));
  return (
    <section aria-labelledby="overview-fleet" className={cn(PANEL, "flex flex-col gap-4 p-5")}>
      <div id="overview-fleet">
        <PanelHeader
          title={t("fleet")}
          lead={t("fleetLead", { count: total })}
          link={{ href: "/admin/riders", label: t("openRiders") }}
        />
      </div>
      <svg
        role="img"
        aria-label={t("fleetSummary", { onDelivery, waiting, offline })}
        viewBox="0 0 100 4"
        preserveAspectRatio="none"
        className="h-3 w-full"
      >
        {total === 0 ? (
          <rect x="0" y="0" width="100" height="4" rx="1" className="fill-rule" />
        ) : (
          <>
            <rect x="0" y="0" width={a} height="4" className={parts[0].fill} />
            <rect x={a} y="0" width={b} height="4" className={parts[1].fill} />
            <rect x={a + b} y="0" width={c} height="4" className={parts[2].fill} />
          </>
        )}
      </svg>
      <dl className="grid grid-cols-3 gap-2">
        {parts.map((part) => (
          <div key={part.key} className="bg-sheet-alt rounded-control flex flex-col-reverse p-3">
            <dd className="font-heading text-title text-ink font-bold tabular-nums">
              {part.value}
            </dd>
            <dt className="text-label text-ink-muted flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", part.dot)} />
              {t(part.key)}
            </dt>
          </div>
        ))}
      </dl>
      {o.fleet.zones.length === 0 ? (
        <p className="text-body text-ink-muted">{t("noAreas")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {o.fleet.zones.map((zone) => {
            const width =
              zone.ordersPerRider === null
                ? zone.liveOrders > 0
                  ? 100
                  : 0
                : Math.round((zone.ordersPerRider / busiest) * 100);
            return (
              <li key={zone.zoneId} data-short={zone.short}>
                <div className="text-body flex justify-between gap-2">
                  <span className="text-ink truncate">{zone.zoneName}</span>
                  <span className={zone.short ? "text-awaiting font-semibold" : "text-ink-muted"}>
                    {zone.liveOrders === 0
                      ? t("quiet")
                      : zone.ordersPerRider === null
                        ? t("noRiders", { count: zone.liveOrders })
                        : t("perRider", { ratio: zone.ordersPerRider })}
                    {zone.short ? <span className="sr-only">{` · ${t("short")}`}</span> : null}
                  </span>
                </div>
                <svg
                  aria-hidden
                  viewBox="0 0 100 2"
                  preserveAspectRatio="none"
                  className="mt-1 h-1.5 w-full"
                >
                  <rect x="0" y="0" width="100" height="2" rx="1" className="fill-rule" />
                  <rect
                    x="0"
                    y="0"
                    width={width}
                    height="2"
                    rx="1"
                    className={zone.short ? "fill-awaiting" : "fill-chart-purple"}
                  />
                </svg>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-label text-ink-muted">{t("fleetLegend")}</p>
    </section>
  );
}

const STATUS_TONE: Record<string, string> = {
  placed: "bg-sheet-alt text-ink",
  accepted: "bg-sheet-alt text-ink",
  preparing: "bg-sheet-alt text-ink",
  ready: "bg-awaiting-wash text-awaiting",
  picked_up: "bg-aura-wash text-aura-strong",
  delivered: "bg-certified-wash text-certified",
  cancelled: "bg-seal-wash text-seal",
  rejected: "bg-seal-wash text-seal",
  failed_delivery: "bg-seal-wash text-seal",
  awaiting_payment: "bg-sheet-alt text-ink",
};

function StatusPill({ status }: { readonly status: string }): JSX.Element {
  const t = useTranslations("Overview.status");
  return (
    <span
      className={cn(
        "text-label inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold",
        STATUS_TONE[status] ?? "bg-sheet-alt text-ink",
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t(status as "placed")}
    </span>
  );
}

function LiveOrders({ o }: { readonly o: Overview }): JSX.Element {
  const t = useTranslations("Overview");
  return (
    <section aria-labelledby="overview-live" className={cn(PANEL, "flex flex-col gap-4 p-5")}>
      <div id="overview-live">
        <PanelHeader
          title={t("live")}
          lead={t("liveLead")}
          link={{ href: "/admin/orders", label: t("seeAll") }}
        />
      </div>
      {o.recentOrders.length === 0 ? (
        <p className="text-body text-ink-muted">{t("liveEmpty")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 sm:hidden">
            {o.recentOrders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/admin/orders/${order.id}`}
                  className="border-rule rounded-control flex items-center justify-between gap-3 border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-body text-link font-mono">{order.code}</p>
                    <p className="text-body text-ink truncate font-semibold">
                      {order.merchantName}
                    </p>
                    <p className="text-label text-ink-muted truncate">
                      {order.zoneName} · {order.riderName ?? t("notAssigned")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-body text-ink font-mono tabular-nums">
                      {formatPeso(order.totalCentavos)}
                    </span>
                    <StatusPill status={order.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="border-rule rounded-control hidden overflow-x-auto border sm:block">
            <table className="text-body w-full">
              <caption className="sr-only">{t("live")}</caption>
              <thead className="bg-sheet-alt text-label text-ink-muted tracking-wider uppercase">
                <tr>
                  {(["order", "merchant", "rider", "total", "status"] as const).map((col) => (
                    <th key={col} scope="col" className="px-4 py-3 text-left font-semibold">
                      {t(`columns.${col}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-rule divide-y">
                {o.recentOrders.map((order) => (
                  <tr key={order.id} data-code={order.code}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="text-link font-mono hover:underline"
                      >
                        {order.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink font-semibold">{order.merchantName}</p>
                      <p className="text-label text-ink-muted">{order.zoneName}</p>
                    </td>
                    <td className={cn("px-4 py-3", order.riderName ? "text-ink" : "text-awaiting")}>
                      {order.riderName ?? t("notAssigned")}
                    </td>
                    <td className="text-ink px-4 py-3 font-mono tabular-nums">
                      {formatPeso(order.totalCentavos)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

const ATTENTION_ICON: Record<AttentionKind, { icon: LucideIcon; tint: string }> = {
  merchant_applications: { icon: Store, tint: "bg-awaiting-wash text-awaiting" },
  rider_documents: { icon: Bike, tint: "bg-awaiting-wash text-awaiting" },
  payouts_failed: { icon: Wallet, tint: "bg-seal-wash text-seal" },
  promo_near_limit: { icon: TicketPercent, tint: "bg-aura-wash text-aura-strong" },
  zone_paused: { icon: Map, tint: "bg-sheet-alt text-ink-muted" },
};

function Attention({ o }: { readonly o: Overview }): JSX.Element {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const pct = (bps: number | null): string =>
    new Intl.NumberFormat(localeTag(locale), { style: "percent" }).format((bps ?? 0) / 10_000);
  return (
    <section
      id="attention"
      aria-labelledby="overview-attention"
      className={cn(PANEL, "flex scroll-mt-24 flex-col gap-4 p-5")}
    >
      <div id="overview-attention">
        <PanelHeader
          title={t("attention")}
          lead={t("attentionCount", { count: o.attention.length })}
        />
      </div>
      {o.attention.length === 0 ? (
        <p className="text-body text-ink-muted">{t("attentionEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {o.attention.map((item) => {
            const { icon: Icon, tint } = ATTENTION_ICON[item.kind];
            const detail =
              item.kind === "promo_near_limit"
                ? t("items.promo_near_limit.detail", {
                    code: item.subject ?? "",
                    percent: pct(item.usedBps),
                  })
                : item.kind === "zone_paused"
                  ? t("items.zone_paused.detail", { name: item.subject ?? "" })
                  : t(`items.${item.kind}.detail`, { count: item.count });
            return (
              <li key={`${item.kind}-${item.subject ?? ""}`} data-kind={item.kind}>
                <Link
                  href={item.href}
                  className="bg-sheet-alt rounded-control hover:ring-rule-strong flex items-center gap-3 p-3 hover:ring-1"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "rounded-control flex size-9 shrink-0 items-center justify-center",
                      tint,
                    )}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-body text-ink block font-semibold">
                      {t(`items.${item.kind}.title`)}
                    </span>
                    <span className="text-label text-ink-muted block truncate">
                      {detail}
                      {item.since
                        ? ` · ${t("since", {
                            date: new Intl.DateTimeFormat(localeTag(locale), {
                              timeZone: "Asia/Manila",
                              day: "numeric",
                              month: "short",
                            }).format(new Date(item.since)),
                          })}`
                        : ""}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="text-ink-muted size-4 shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
