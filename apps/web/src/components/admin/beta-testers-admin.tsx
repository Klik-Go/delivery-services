"use client";

import type { BetaTesterOverview, BetaTesterRecord, UnlistedCustomer } from "@klikgo/core";
import { BETA_TESTER_NOTE_MAX } from "@klikgo/types";
import { Badge, Button, Field, TextInput } from "@klikgo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent, type JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { fetchData, requestJson } from "@/lib/post-json";
import type { Wire } from "./wire";

type Overview = Wire<BetaTesterOverview>;
type Tester = Wire<BetaTesterRecord>;
type Customer = Wire<UnlistedCustomer>;

const QUERY_KEY = ["beta-testers"] as const;

/** "+639171234567" → "0917 123 4567", the way people write it. */
export function localPhone(phone: string): string {
  const national = phone.startsWith("+63") ? `0${phone.slice(3)}` : phone;
  return national.length === 11
    ? `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`
    : national;
}

function useManilaDate(): (iso: string) => string {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale === "fil" ? "fil-PH" : "en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return (iso) => format.format(new Date(iso));
}

/**
 * The Beta testers page (Phase 14.11): the numbers taking part in the beta, the switch that
 * keeps the test code to those numbers, and customers who signed in but are not on the list.
 */
export function BetaTestersAdmin(): JSX.Element {
  const t = useTranslations("BetaTesters");
  const overview = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => fetchData<Overview>("/api/admin/beta-testers", t("failed")),
  });

  if (overview.isPending) return <p className="text-ink-muted">{t("loading")}</p>;
  if (overview.isError) return <FormError message={overview.error.message} />;
  const { listOnly, testers, unlisted } = overview.data;

  return (
    <div className="flex flex-col gap-6">
      <ListSwitch listOnly={listOnly} count={testers.length} />
      <AddNumber />
      <section aria-labelledby="beta-list-heading" className="flex flex-col gap-3">
        <h2 id="beta-list-heading" className="text-ink text-lg font-semibold">
          {t("list.title", { count: testers.length })}
        </h2>
        {testers.length === 0 ? (
          <p className="text-ink-muted" data-testid="beta-list-empty">
            {t("list.empty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="beta-list">
            {testers.map((tester) => (
              <TesterRow key={tester.id} tester={tester} />
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="beta-unlisted-heading" className="flex flex-col gap-3">
        <h2 id="beta-unlisted-heading" className="text-ink text-lg font-semibold">
          {t("unlisted.title", { count: unlisted.length })}
        </h2>
        <p className="text-ink-muted text-sm">{t("unlisted.lead")}</p>
        {unlisted.length === 0 ? (
          <p className="text-ink-muted" data-testid="beta-unlisted-empty">
            {t("unlisted.empty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="beta-unlisted">
            {unlisted.map((customer) => (
              <UnlistedRow key={customer.userId} customer={customer} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ListSwitch({
  listOnly,
  count,
}: {
  readonly listOnly: boolean;
  readonly count: number;
}): JSX.Element {
  const t = useTranslations("BetaTesters.switch");
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flip = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await requestJson<unknown>(
      "PUT",
      "/api/admin/beta-testers/switch",
      { enabled: !listOnly },
      t("failed"),
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  return (
    <section
      aria-labelledby="beta-switch-heading"
      className="border-border flex flex-col gap-3 rounded-xl border p-4"
      data-testid="beta-switch"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="beta-switch-heading" className="text-ink text-lg font-semibold">
          {t("title")}
        </h2>
        <Badge tone={listOnly ? "certified" : "muted"} data-testid="beta-switch-state">
          {listOnly ? t("on") : t("off")}
        </Badge>
      </div>
      <p className="text-ink text-sm">{listOnly ? t("onLead") : t("offLead")}</p>
      {!listOnly && count === 0 ? (
        <p className="text-ink-muted text-sm">{t("needsNumbers")}</p>
      ) : null}
      <Button
        variant={listOnly ? "secondary" : "primary"}
        className="self-start"
        disabled={busy || (!listOnly && count === 0)}
        onClick={() => void flip()}
      >
        {listOnly ? t("turnOff") : t("turnOn")}
      </Button>
      {error ? <FormError message={error} /> : null}
    </section>
  );
}

function AddNumber(): JSX.Element {
  const t = useTranslations("BetaTesters.add");
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setAdded(null);
    const body = note.trim() ? { phone, note: note.trim() } : { phone };
    const result = await requestJson<Tester>("POST", "/api/admin/beta-testers", body, t("failed"));
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPhone("");
    setNote("");
    setAdded(t("added", { phone: localPhone(result.data.phone) }));
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="border-border flex flex-col gap-3 rounded-xl border p-4"
      aria-labelledby="beta-add-heading"
    >
      <h2 id="beta-add-heading" className="text-ink text-lg font-semibold">
        {t("title")}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        <Field id="beta-phone" label={t("phone")} hint={t("phoneHint")} required>
          <TextInput
            id="beta-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={30}
            required
            aria-describedby="beta-phone-hint"
          />
        </Field>
        <Field id="beta-note" label={t("note")} hint={t("noteHint")}>
          <TextInput
            id="beta-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={BETA_TESTER_NOTE_MAX}
            aria-describedby="beta-note-hint"
          />
        </Field>
      </div>
      <Button type="submit" className="self-start" disabled={busy || phone.trim() === ""}>
        {t("submit")}
      </Button>
      {added ? (
        <p role="status" className="text-certified text-sm">
          {added}
        </p>
      ) : null}
      {error ? <FormError message={error} /> : null}
    </form>
  );
}

function TesterRow({ tester }: { readonly tester: Tester }): JSX.Element {
  const t = useTranslations("BetaTesters.list");
  const date = useManilaDate();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await requestJson<unknown>(
      "DELETE",
      `/api/admin/beta-testers/${tester.id}`,
      undefined,
      t("failed"),
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  return (
    <li
      className="border-border flex flex-col gap-2 rounded-xl border p-4"
      data-beta-tester={tester.phone}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-ink font-semibold tabular-nums">{localPhone(tester.phone)}</p>
        <Badge tone={tester.hasAccount ? "certified" : "awaiting"}>
          {tester.hasAccount ? t("hasAccount") : t("noAccount")}
        </Badge>
      </div>
      {tester.note || tester.customerName ? (
        <p className="text-ink text-sm">
          {[tester.note, tester.customerName].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <p className="text-ink-muted text-sm">
        {tester.addedByName
          ? t("addedBy", { date: date(tester.addedAt), name: tester.addedByName })
          : t("addedOn", { date: date(tester.addedAt) })}
      </p>
      {confirming ? (
        <div className="flex flex-col gap-2">
          <p className="text-ink text-sm">{t("confirm", { phone: localPhone(tester.phone) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              {t("confirmRemove")}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="destructive" className="self-start" onClick={() => setConfirming(true)}>
          {t("remove")}
        </Button>
      )}
      {error ? <FormError message={error} /> : null}
    </li>
  );
}

function UnlistedRow({ customer }: { readonly customer: Customer }): JSX.Element {
  const t = useTranslations("BetaTesters.unlisted");
  const date = useManilaDate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const body = customer.name
      ? { phone: customer.phone, note: customer.name }
      : { phone: customer.phone };
    const result = await requestJson<unknown>("POST", "/api/admin/beta-testers", body, t("failed"));
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  return (
    <li
      className="border-border flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4"
      data-unlisted={customer.phone}
    >
      <div className="flex flex-col gap-1">
        <p className="text-ink font-semibold tabular-nums">{localPhone(customer.phone)}</p>
        <p className="text-ink-muted text-sm">
          {customer.name
            ? t("joinedNamed", { name: customer.name, date: date(customer.joinedAt) })
            : t("joined", { date: date(customer.joinedAt) })}
        </p>
      </div>
      <Button variant="secondary" disabled={busy} onClick={() => void add()}>
        {t("add")}
      </Button>
      {error ? <FormError message={error} /> : null}
    </li>
  );
}
