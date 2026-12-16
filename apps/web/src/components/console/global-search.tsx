"use client";

import type { SearchHit } from "@klikgo/core";
import { CONSOLE_SEARCH_KINDS, CONSOLE_SEARCH_MIN } from "@klikgo/types";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useDeferredValue, useId, useRef, useState, type JSX } from "react";
import { fetchData } from "@/lib/post-json";

/**
 * "Search orders, people, merchants, codes". An inline field from lg up; on phones a search
 * button that opens the same field in a full-width dialog. Results are grouped by kind.
 */
export function GlobalSearch(): JSX.Element {
  const t = useTranslations("Console.search");
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="hidden w-full max-w-md lg:block">
        <SearchField />
      </div>
      <button
        type="button"
        aria-label={t("open")}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="rounded-control border-rule bg-sheet text-ink-muted hover:border-aura-ring hover:text-aura-strong size-tap inline-flex shrink-0 items-center justify-center border transition-colors lg:hidden"
      >
        <Search aria-hidden className="size-[18px]" />
      </button>
      <dialog
        ref={dialog}
        aria-label={t("label")}
        className="bg-sheet text-ink shadow-overlay backdrop:bg-ink/40 fixed inset-x-0 top-0 m-0 max-h-dvh w-full max-w-full overflow-y-auto p-4 lg:hidden"
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
        }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <SearchField autoFocus />
          </div>
          <button
            type="button"
            aria-label={t("open")}
            onClick={() => dialog.current?.close()}
            className="rounded-control border-rule text-ink-muted size-tap inline-flex shrink-0 items-center justify-center border"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </dialog>
    </>
  );
}

const DETAILS = ["rider", "admin", "coordinator", "active", "paused"] as const;

/** Person roles and promo states are words the console translates; anything else is data. */
function detailLabel(
  t: ReturnType<typeof useTranslations<"Console.search">>,
  detail: string,
): string {
  const known = DETAILS.find((key) => key === detail);
  return known ? t(`details.${known}`) : detail;
}

function SearchField({ autoFocus = false }: { readonly autoFocus?: boolean }): JSX.Element {
  const t = useTranslations("Console.search");
  const id = useId();
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const deferred = useDeferredValue(term.trim());
  const ready = deferred.length >= CONSOLE_SEARCH_MIN;
  const results = useQuery({
    queryKey: ["console-search", deferred],
    queryFn: () =>
      fetchData<SearchHit[]>(`/api/admin/search?q=${encodeURIComponent(deferred)}`, t("failed")),
    enabled: ready,
    staleTime: 30_000,
  });
  const showPanel = open && term.trim().length > 0;

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t("label")}
      </label>
      <Search
        aria-hidden
        className="text-ink-muted pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2"
      />
      <input
        id={id}
        type="search"
        autoComplete="off"
        // A dialog's field takes focus when it opens; the inline one never steals it.
        autoFocus={autoFocus}
        value={term}
        placeholder={t("placeholder")}
        aria-controls={`${id}-results`}
        aria-expanded={showPanel}
        role="combobox"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        className="rounded-control border-rule bg-sheet text-body text-ink placeholder:text-ink-muted focus-visible:border-aura-ring min-h-tap lg:min-h-control w-full border pr-3 pl-10"
      />
      {showPanel ? (
        <div
          id={`${id}-results`}
          role="region"
          aria-live="polite"
          aria-label={t("label")}
          className="bg-sheet border-rule rounded-panel shadow-overlay z-40 mt-2 max-h-[70dvh] w-full overflow-y-auto border p-2 lg:absolute"
        >
          {!ready ? (
            <p className="text-body text-ink-muted p-2">{t("short")}</p>
          ) : results.isPending ? (
            <p className="text-body text-ink-muted p-2">{t("searching")}</p>
          ) : results.isError ? (
            <p className="text-body text-seal p-2">{t("failed")}</p>
          ) : results.data.length === 0 ? (
            <p className="text-body text-ink-muted p-2">{t("empty", { query: deferred })}</p>
          ) : (
            CONSOLE_SEARCH_KINDS.map((kind) => {
              const hits = results.data.filter((hit) => hit.kind === kind);
              if (hits.length === 0) return null;
              return (
                <section key={kind} className="py-1">
                  <h3 className="text-mark text-ink-muted px-2 py-1 font-semibold tracking-wider uppercase">
                    {t(`kinds.${kind}`)}
                  </h3>
                  <ul>
                    {hits.map((hit) => (
                      <li key={`${hit.kind}-${hit.id}`}>
                        <Link
                          href={hit.href}
                          onClick={() => setOpen(false)}
                          className="rounded-control hover:bg-sheet-alt focus-visible:bg-sheet-alt flex items-baseline justify-between gap-3 px-2 py-2"
                        >
                          <span
                            className={
                              hit.kind === "order" || hit.kind === "promo"
                                ? "text-body text-link font-mono"
                                : "text-body text-ink font-medium"
                            }
                          >
                            {hit.title}
                          </span>
                          <span className="text-label text-ink-muted truncate">
                            {hit.kind === "person" || hit.kind === "promo"
                              ? detailLabel(t, hit.detail)
                              : hit.detail}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
