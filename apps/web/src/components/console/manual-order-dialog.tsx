"use client";

import {
  formatPeso,
  type ManualOrderCustomerView,
  type MenuCategoryView,
  type OpsMerchant,
  type PlacedOrder,
  type Storefront,
} from "@klikgo/core";
import { Button } from "@klikgo/ui";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type JSX } from "react";
import type { Wire } from "@/components/admin/wire";
import { fetchData, requestJson } from "@/lib/post-json";
import { FormDialog } from "./records/record-dialogs";
import { DESK, SelectInput } from "./records/record-kit";

interface Line {
  readonly itemId: string;
  readonly name: string;
  readonly priceCentavos: number;
  readonly quantity: number;
  /** One option per required group, picked by the operator. */
  readonly optionIds: readonly string[];
}

const INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * "Create manual order": a phone order for a customer who already uses KlikGo. The operator
 * finds them by phone, picks one of their saved addresses, a store and items; the order goes
 * through the normal checkout as that customer (server prices, cash on delivery), and the
 * reason lands in the audit log. The total shown here is an estimate; the server sets the price.
 */
export function ManualOrderDialog({
  open,
  onClose,
  onPlaced,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onPlaced: (code: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleOrders.manual");
  const tRecords = useTranslations("Records");
  const ids = { phone: useId(), address: useId(), store: useId(), reason: useId() };
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Wire<ManualOrderCustomerView> | null>(null);
  const [looking, setLooking] = useState(false);
  const [addressId, setAddressId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stores = useQuery({
    queryKey: ["admin-stores"],
    queryFn: () => fetchData<Wire<OpsMerchant>[]>("/api/admin/stores", tRecords("failed")),
    enabled: open,
  });
  const store = (stores.data ?? []).find((s) => s.id === storeId) ?? null;
  const menu = useQuery({
    queryKey: ["storefront", store?.slug],
    queryFn: () =>
      fetchData<Wire<{ store: Storefront; menu: MenuCategoryView[] }>>(
        `/api/stores/${store?.slug ?? ""}`,
        tRecords("failed"),
      ),
    enabled: store !== null,
  });

  const reset = () => {
    setPhone("");
    setCustomer(null);
    setAddressId("");
    setStoreId("");
    setLines([]);
    setReason("");
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const lookUp = async () => {
    setLooking(true);
    setError(null);
    const found = await requestJson<Wire<ManualOrderCustomerView>>(
      "GET",
      `/api/admin/orders/customer?phone=${encodeURIComponent(phone)}`,
      undefined,
      tRecords("failed"),
    );
    setLooking(false);
    if (!found.ok) {
      setCustomer(null);
      setError(found.message);
      return;
    }
    setCustomer(found.data);
    setAddressId(found.data.addresses[0]?.id ?? "");
  };

  const add = (item: Wire<MenuCategoryView>["items"][number]) => {
    const optionIds = item.modifierGroups
      .filter((group) => group.required)
      .map((group) => group.options.find((option) => option.isAvailable)?.id)
      .filter((id): id is string => id !== undefined);
    const extra = item.modifierGroups
      .flatMap((group) => group.options)
      .filter((option) => optionIds.includes(option.id))
      .reduce((sum, option) => sum + option.priceDeltaCentavos, 0);
    setLines((current) => {
      const existing = current.find((line) => line.itemId === item.id);
      if (existing)
        return current.map((line) =>
          line.itemId === item.id ? { ...line, quantity: Math.min(50, line.quantity + 1) } : line,
        );
      return [
        ...current,
        {
          itemId: item.id,
          name: item.name,
          priceCentavos: item.priceCentavos + extra,
          quantity: 1,
          optionIds,
        },
      ];
    });
  };
  const step = (itemId: string, delta: number) =>
    setLines((current) =>
      current
        .map((line) =>
          line.itemId === itemId ? { ...line, quantity: line.quantity + delta } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  const estimate = lines.reduce((sum, line) => sum + line.priceCentavos * line.quantity, 0);

  const place = async () => {
    if (!customer) {
      setError(t("findFirst"));
      return;
    }
    setBusy(true);
    setError(null);
    const placed = await requestJson<Wire<PlacedOrder>>(
      "POST",
      "/api/admin/orders",
      {
        customerPhone: phone,
        merchantId: storeId,
        addressId,
        items: lines.map((line) => ({
          itemId: line.itemId,
          quantity: line.quantity,
          optionIds: line.optionIds,
        })),
        reason,
      },
      tRecords("failed"),
    );
    setBusy(false);
    if (!placed.ok) {
      setError(placed.message);
      return;
    }
    reset();
    onPlaced(placed.data.code);
  };

  const activeStores = (stores.data ?? []).filter((s) => s.status === "active");
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t("title")}
      submitLabel={t("submit")}
      busyLabel={t("placing")}
      busy={busy}
      error={error}
      onSubmit={() => void place()}
    >
      <p className="text-record text-ink-muted">{t("hint")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.phone} className="text-record text-ink font-medium">
          {t("phone")}
        </label>
        <div className="flex gap-2">
          <input
            id={ids.phone}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            placeholder="0917 555 0142"
            onChange={(event) => {
              setPhone(event.target.value);
              setCustomer(null);
            }}
            className={INPUT}
          />
          <Button
            variant="secondary"
            className={DESK}
            disabled={looking || phone.trim().length < 7}
            onClick={() => void lookUp()}
          >
            <Search aria-hidden className="size-4" />
            {looking ? t("finding") : t("find")}
          </Button>
        </div>
      </div>
      {customer ? (
        <>
          <p
            className="rounded-control bg-aura-wash text-record text-ink px-3 py-2"
            aria-live="polite"
          >
            {t("found", { name: customer.name ?? t("noName") })}
          </p>
          {customer.addresses.length === 0 ? (
            <p role="alert" className="text-record text-seal">
              {t("noAddresses")}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={ids.address} className="text-record text-ink font-medium">
                {t("address")}
              </label>
              <SelectInput
                id={ids.address}
                value={addressId}
                onChange={(event) => setAddressId(event.target.value)}
              >
                {customer.addresses.map((address) => (
                  <option key={address.id} value={address.id}>
                    {[address.label, address.street, address.barangay, address.city]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
              </SelectInput>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.store} className="text-record text-ink font-medium">
              {t("store")}
            </label>
            <SelectInput
              id={ids.store}
              value={storeId}
              onChange={(event) => {
                setStoreId(event.target.value);
                setLines([]);
              }}
            >
              <option value="">{t("chooseStore")}</option>
              {activeStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectInput>
          </div>
          {menu.data ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-record text-ink mb-1 font-medium">{t("items")}</legend>
              {menu.data.store.isOpen ? null : (
                <p role="alert" className="text-record text-seal">
                  {t("storeClosed")}
                </p>
              )}
              <ul className="border-rule rounded-control max-h-56 divide-y overflow-y-auto border">
                {menu.data.menu.flatMap((category) =>
                  category.items
                    .filter((item) => item.isAvailable)
                    .map((item) => (
                      <li
                        key={item.id}
                        className="border-rule flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <span className="min-w-0">
                          <span className="text-record text-ink block truncate">{item.name}</span>
                          <span className="text-label text-ink-muted font-mono">
                            {formatPeso(item.priceCentavos)}
                          </span>
                        </span>
                        <button
                          type="button"
                          aria-label={t("addItem", { name: item.name })}
                          onClick={() => add(item)}
                          className="rounded-control border-rule text-link hover:bg-action-wash size-tap lg:size-control inline-flex shrink-0 items-center justify-center border"
                        >
                          <Plus aria-hidden className="size-4" />
                        </button>
                      </li>
                    )),
                )}
              </ul>
            </fieldset>
          ) : menu.isFetching ? (
            <p role="status" className="text-record text-ink-muted">
              {tRecords("loading")}
            </p>
          ) : null}
          {lines.length > 0 ? (
            <section aria-label={t("cart")} className="flex flex-col gap-2">
              <ul className="flex flex-col gap-1">
                {lines.map((line) => (
                  <li key={line.itemId} className="flex items-center justify-between gap-2">
                    <span className="text-record text-ink min-w-0 truncate">{line.name}</span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={t("less", { name: line.name })}
                        onClick={() => step(line.itemId, -1)}
                        className="rounded-control border-rule size-tap lg:size-control inline-flex items-center justify-center border"
                      >
                        <Minus aria-hidden className="size-4" />
                      </button>
                      <span className="text-record w-6 text-center tabular-nums">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={t("more", { name: line.name })}
                        onClick={() => step(line.itemId, 1)}
                        className="rounded-control border-rule size-tap lg:size-control inline-flex items-center justify-center border"
                      >
                        <Plus aria-hidden className="size-4" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-record text-ink-muted">
                {t("estimate", { amount: formatPeso(estimate) })}
              </p>
            </section>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.reason} className="text-record text-ink font-medium">
              {t("reason")}
            </label>
            <input
              id={ids.reason}
              value={reason}
              maxLength={300}
              placeholder={t("reasonPlaceholder")}
              onChange={(event) => setReason(event.target.value)}
              className={INPUT}
            />
          </div>
        </>
      ) : null}
    </FormDialog>
  );
}
