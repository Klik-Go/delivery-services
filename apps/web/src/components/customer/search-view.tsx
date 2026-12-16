"use client";

import { formatPeso, type SearchGroup, type StoreCard } from "@klikgo/core";
import { MERCHANT_CATEGORIES } from "@klikgo/types";
import { Button, Skeleton, TextInput } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  History,
  MapPin,
  SearchX,
  Search as SearchIcon,
  ShoppingBasket,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState, type JSX } from "react";
import { fetchData } from "@/lib/post-json";
import { BottomSheet } from "./bottom-sheet";
import { Chip, Initials } from "./chips";
import { StatePanel } from "./states";

const RECENT_KEY = "klikgo-recent-searches";
const RECENT_MAX = 8;

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string").slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(list: readonly string[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(RECENT_KEY);
    else localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Private mode: recent searches simply are not kept.
  }
}

/** 1130 m → "1.1 km"; under a kilometre stays in metres. */
export function formatDistance(meters: number): string {
  return meters < 1000
    ? `${String(Math.max(50, Math.round(meters / 50) * 50))} m`
    : `${(meters / 1000).toFixed(1)} km`;
}

interface Filters {
  category: string;
  openNow: boolean;
  freeDelivery: boolean;
  sort: "relevance" | "distance";
}

const NO_FILTERS: Filters = {
  category: "",
  openNow: false,
  freeDelivery: false,
  sort: "relevance",
};

const RESULT_TYPES = ["all", "dishes", "stores"] as const;
type ResultType = (typeof RESULT_TYPES)[number];

/** Free delivery has no server filter; the cards carry it, so it filters here. */
function applyClientFilters(groups: readonly SearchGroup[], filters: Filters): SearchGroup[] {
  return groups.filter((group) => !filters.freeDelivery || group.store.freeDelivery);
}

function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * Search (canvas: Search): stores and dishes near the delivery pin, recent searches, category
 * shortcuts, All / Dishes / Stores tabs, a filters sheet and a no-match state that offers Pabili.
 */
export function SearchView({
  hasLocation,
  initialCategory,
  pabiliEnabled = false,
}: {
  readonly hasLocation: boolean;
  readonly initialCategory: string | null;
  readonly pabiliEnabled?: boolean;
}): JSX.Element {
  const t = useTranslations("Customer.search");
  const tApp = useTranslations("CustomerApp.search");
  const tStore = useTranslations("Customer.store");
  const tCategories = useTranslations("Customer.categories");
  const online = useOnline();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [type, setType] = useState<ResultType>("all");
  const [filters, setFilters] = useState<Filters>({
    ...NO_FILTERS,
    category: initialCategory ?? "",
  });

  useEffect(() => {
    // localStorage is only readable after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecent(readRecent());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const params = new URLSearchParams({
    q,
    sort: filters.sort,
    ...(filters.openNow ? { openNow: "true" } : {}),
    ...(filters.category ? { category: filters.category } : {}),
  });
  // The search API needs words; a category only narrows them (home tiles preselect one).
  const searching = q.length > 0;
  const results = useQuery({
    queryKey: ["search", params.toString()],
    enabled: hasLocation && searching,
    queryFn: () => fetchData<SearchGroup[]>(`/api/search?${params.toString()}`, tApp("failed")),
  });

  useEffect(() => {
    if (!results.isSuccess || q.length < 2) return;
    const next = [q, ...readRecent().filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(
      0,
      RECENT_MAX,
    );
    writeRecent(next);
  }, [results.isSuccess, q]);

  function removeRecent(entry: string): void {
    const next = recent.filter((r) => r !== entry);
    setRecent(next);
    writeRecent(next);
  }

  function clearSearch(): void {
    setText("");
    setQ("");
    setFilters(NO_FILTERS);
    setType("all");
  }

  const groups = results.data ? applyClientFilters(results.data, filters) : null;
  const dishes =
    groups?.flatMap((group) => group.dishes.map((dish) => ({ ...dish, store: group.store }))) ?? [];
  const activeFilters =
    Number(filters.category !== "") +
    Number(filters.openNow) +
    Number(filters.freeDelivery) +
    Number(filters.sort !== "relevance");

  const header = (
    <div className="flex items-center gap-2">
      <Link
        href="/"
        aria-label={tApp("back")}
        className="text-ink hover:bg-sheet-alt rounded-control size-tap inline-flex shrink-0 items-center justify-center"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <label className="relative flex-1">
        <span className="sr-only">{t("label")}</span>
        <SearchIcon
          aria-hidden
          className="text-ink-muted absolute top-1/2 left-3 z-10 size-5 -translate-y-1/2"
        />
        <TextInput
          type="search"
          // The screen exists to type into; focus lands where the customer expects it.
          autoFocus
          value={text}
          enterKeyHint="search"
          placeholder={tApp("placeholder")}
          onChange={(event) => setText(event.target.value)}
          className="rounded-full pr-3 pl-10"
        />
      </label>
      <button
        type="button"
        onClick={() => setFiltersOpen(true)}
        aria-label={
          activeFilters > 0 ? tApp("filtersActive", { count: activeFilters }) : t("filters")
        }
        data-testid="search-filters"
        className="border-rule bg-sheet text-ink hover:border-aura-ring rounded-control size-tap relative inline-flex shrink-0 items-center justify-center border"
      >
        <SlidersHorizontal aria-hidden className="size-5" />
        {activeFilters > 0 ? (
          <span
            aria-hidden
            className="bg-aura-ring ring-sheet absolute top-2 right-2 size-2.5 rounded-full ring-2"
          />
        ) : null}
      </button>
    </div>
  );

  if (!hasLocation)
    return (
      <div className="flex flex-col gap-4">
        {header}
        <StatePanel
          icon={<MapPin />}
          title={t("needAddress")}
          lead={tApp("needAddressLead")}
          testId="search-no-address"
          action={
            <Button asChild>
              <Link href="/address">{tApp("setAddress")}</Link>
            </Button>
          }
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      {header}

      {!online ? (
        <StatePanel
          icon={<WifiOff />}
          tone="awaiting"
          title={tApp("offlineTitle")}
          lead={tApp("offlineLead")}
          testId="search-offline"
        />
      ) : null}

      {!searching ? (
        <>
          {recent.length > 0 ? (
            <section aria-labelledby="recent-heading" className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 id="recent-heading" className="text-title text-ink">
                  {t("recent")}
                </h2>
                <button
                  type="button"
                  className="text-link min-h-tap text-record px-2 font-semibold"
                  onClick={() => {
                    setRecent([]);
                    writeRecent([]);
                  }}
                >
                  {t("clearRecent")}
                </button>
              </div>
              <ul className="bg-sheet border-rule rounded-panel divide-rule divide-y border">
                {recent.map((entry) => (
                  <li key={entry} className="flex items-center gap-1 pl-3">
                    <History aria-hidden className="text-ink-faint size-4 shrink-0" />
                    <button
                      type="button"
                      onClick={() => setText(entry)}
                      className="text-body text-ink min-h-tap flex-1 truncate px-2 text-left"
                    >
                      {entry}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRecent(entry)}
                      aria-label={tApp("removeRecent", { term: entry })}
                      className="text-ink-muted hover:text-ink size-tap inline-flex shrink-0 items-center justify-center"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="browse-heading" className="flex flex-col gap-2">
            <h2 id="browse-heading" className="text-title text-ink">
              {tApp("browse")}
            </h2>
            <div
              role="radiogroup"
              aria-labelledby="browse-heading"
              className="flex flex-wrap gap-2"
            >
              {["", ...MERCHANT_CATEGORIES].map((category) => (
                <Chip
                  key={category || "any"}
                  selected={filters.category === category}
                  onClick={() => setFilters((f) => ({ ...f, category }))}
                >
                  {category ? tCategories(category) : t("any")}
                </Chip>
              ))}
            </div>
            <p className="text-record text-ink-muted">
              {filters.category
                ? tApp("typeIn", { category: tCategories(filters.category) })
                : tApp("typeAnything")}
            </p>
          </section>
        </>
      ) : null}

      {searching ? (
        <section aria-labelledby="results-heading" className="flex flex-col gap-3">
          <h2 id="results-heading" className="sr-only">
            {tApp("results")}
          </h2>
          <div
            role="radiogroup"
            aria-label={tApp("resultType")}
            className="-mx-4 flex gap-2 overflow-x-auto px-4"
          >
            {RESULT_TYPES.map((option) => (
              <Chip
                key={option}
                selected={type === option}
                onClick={() => setType(option)}
                testId={`result-type-${option}`}
              >
                {tApp(`type.${option}`)}
              </Chip>
            ))}
          </div>
          {groups ? (
            <p className="text-record text-ink-muted" aria-live="polite" data-testid="result-count">
              {tApp("countLine", { stores: groups.length, dishes: dishes.length })}
            </p>
          ) : null}

          {results.isError ? (
            <StatePanel
              icon={<SearchX />}
              tone="seal"
              title={tApp("failed")}
              lead={tApp("failedLead")}
              testId="search-error"
              action={
                <Button variant="secondary" onClick={() => void results.refetch()}>
                  {tApp("retry")}
                </Button>
              }
            />
          ) : null}

          {results.isFetching && !results.data ? (
            <div className="flex flex-col gap-2" aria-busy aria-label={tApp("loading")}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 w-full" rounded="panel" />
              ))}
            </div>
          ) : null}

          {groups && groups.length === 0 ? (
            <StatePanel
              icon={<SearchX />}
              title={t("noResults", { q })}
              lead={pabiliEnabled ? tApp("noResultsLeadPabili") : tApp("noResultsLead")}
              testId="search-empty"
              action={
                <div className="flex flex-col items-center gap-2">
                  {pabiliEnabled ? (
                    <Button asChild>
                      <Link href="/pabili">
                        <ShoppingBasket aria-hidden className="size-4" />
                        {tApp("askRider")}
                      </Link>
                    </Button>
                  ) : null}
                  <Button variant="ghost" onClick={clearSearch}>
                    {tApp("clear")}
                  </Button>
                </div>
              }
            />
          ) : null}

          {groups && groups.length > 0 && type === "dishes" ? (
            dishes.length > 0 ? (
              <ul
                aria-label={t("dishes")}
                className="bg-sheet border-rule rounded-panel divide-rule divide-y border"
              >
                {dishes.map((dish) => (
                  <li key={dish.itemId}>
                    <DishRow
                      name={dish.name}
                      store={dish.store}
                      price={dish.isAvailable ? formatPeso(dish.priceCentavos) : tStore("soldOut")}
                      available={dish.isAvailable}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-ink-muted">{tApp("noDishes")}</p>
            )
          ) : null}

          {groups && groups.length > 0 && type !== "dishes" ? (
            <ul className="flex flex-col gap-3">
              {groups.map((group) => (
                <li
                  key={group.store.merchantId}
                  className="bg-sheet border-rule rounded-panel shadow-panel overflow-hidden border"
                >
                  <StoreRow store={group.store} />
                  {type === "all" && group.dishes.length > 0 ? (
                    <ul
                      aria-label={`${t("dishes")}: ${group.store.name}`}
                      className="border-rule divide-rule divide-y border-t"
                    >
                      {group.dishes.map((dish) => (
                        <li key={dish.itemId}>
                          <DishRow
                            name={dish.name}
                            store={null}
                            price={
                              dish.isAvailable ? formatPeso(dish.priceCentavos) : tStore("soldOut")
                            }
                            available={dish.isAvailable}
                            href={`/s/${group.store.slug}`}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t("filters")}
        closeLabel={tStore("close")}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
              {tApp("reset")}
            </Button>
            <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
              {groups ? tApp("showCount", { count: groups.length }) : t("apply")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-label text-ink-muted mb-2">{t("sort")}</legend>
            <div role="radiogroup" aria-label={t("sort")} className="flex flex-wrap gap-2">
              {(["relevance", "distance"] as const).map((sort) => (
                <Chip
                  key={sort}
                  selected={filters.sort === sort}
                  onClick={() => setFilters((f) => ({ ...f, sort }))}
                >
                  {t(sort)}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-label text-ink-muted mb-2">{t("category")}</legend>
            <div role="radiogroup" aria-label={t("category")} className="flex flex-wrap gap-2">
              {["", ...MERCHANT_CATEGORIES].map((category) => (
                <Chip
                  key={category || "any"}
                  selected={filters.category === category}
                  onClick={() => setFilters((f) => ({ ...f, category }))}
                >
                  {category ? tCategories(category) : t("any")}
                </Chip>
              ))}
            </div>
          </fieldset>
          <div className="divide-rule divide-y">
            <label className="min-h-tap text-body text-ink flex items-center justify-between gap-3 py-2">
              {tApp("freeDelivery")}
              <input
                type="checkbox"
                role="switch"
                className="accent-action size-5"
                checked={filters.freeDelivery}
                onChange={(e) => setFilters((f) => ({ ...f, freeDelivery: e.target.checked }))}
              />
            </label>
            <label className="min-h-tap text-body text-ink flex items-center justify-between gap-3 py-2">
              {t("openNow")}
              <input
                type="checkbox"
                role="switch"
                className="accent-action size-5"
                checked={filters.openNow}
                onChange={(e) => setFilters((f) => ({ ...f, openNow: e.target.checked }))}
              />
            </label>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

/** A store in the results: initials, name, then rating, distance and the delivery fee. */
function StoreRow({ store }: { readonly store: StoreCard }): JSX.Element {
  const t = useTranslations("Customer");
  const tApp = useTranslations("CustomerApp.search");
  return (
    <Link
      href={`/s/${store.slug}`}
      className="hover:bg-sheet-alt focus-visible:outline-aura-ring flex items-center gap-3 px-3 py-3"
    >
      <Initials name={store.name} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body text-ink truncate font-semibold">{store.name}</span>
        <span className="text-record text-ink-muted truncate font-mono tabular-nums">
          {store.ratingCount > 0 ? `★ ${store.ratingAvg.toFixed(1)} · ` : `${t("new")} · `}
          {formatDistance(store.distanceMeters)} · {formatPeso(store.deliveryFeeCentavos)}
          {store.opening.open ? "" : ` · ${tApp("closed")}`}
        </span>
      </span>
    </Link>
  );
}

/** A dish row: name (and store when listed alone), price on the right, links to the store. */
function DishRow({
  name,
  store,
  price,
  available,
  href,
}: {
  readonly name: string;
  readonly store: StoreCard | null;
  readonly price: string;
  readonly available: boolean;
  readonly href?: string;
}): JSX.Element {
  return (
    <Link
      href={href ?? (store ? `/s/${store.slug}` : "/")}
      className="hover:bg-sheet-alt min-h-tap flex items-center justify-between gap-3 px-3 py-2"
    >
      <span className="flex min-w-0 flex-col">
        <span className="text-body text-ink truncate">{name}</span>
        {store ? (
          <span className="text-record text-ink-muted truncate">
            {store.name} · {formatDistance(store.distanceMeters)}
          </span>
        ) : null}
      </span>
      <span
        className={`text-record shrink-0 font-mono tabular-nums ${available ? "text-ink" : "text-ink-muted"}`}
      >
        {price}
      </span>
    </Link>
  );
}
