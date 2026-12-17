"use client";

import { Button, cn } from "@klikgo/ui";
import { Check, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type JSX,
  type ReactNode,
} from "react";
import { DESK } from "./record-kit";

/**
 * The native dialog shown as a modal while `open` is true (focus trap, Esc and the backdrop come
 * free). Esc and a click on the backdrop call onClose instead of closing it behind React's back.
 */
function Modal({
  open,
  onClose,
  labelledBy,
  className,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly labelledBy: string;
  readonly className: string;
  readonly children: ReactNode;
}): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}

function CloseButton({ onClose }: { readonly onClose: () => void }): JSX.Element {
  const t = useTranslations("Records");
  return (
    <button
      type="button"
      aria-label={t("close")}
      onClick={onClose}
      className="rounded-control border-rule text-ink-muted hover:text-ink size-tap lg:size-control inline-flex shrink-0 items-center justify-center border"
    >
      <X aria-hidden className="size-5" />
    </button>
  );
}

/**
 * A record's details: a side drawer from lg up, a bottom sheet on phones. The eyebrow ("Order
 * details") carries the purple accent; the footer holds Close and the record's main action.
 */
export function RecordDrawer({
  open,
  onClose,
  eyebrow,
  title,
  footer,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly eyebrow: string;
  readonly title: string;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={id}
      className="bg-sheet text-ink shadow-overlay backdrop:bg-ink/40 rounded-t-panel fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-full p-0 lg:inset-y-0 lg:right-0 lg:left-auto lg:h-dvh lg:max-h-dvh lg:max-w-xl lg:rounded-none"
    >
      <div className="flex max-h-[90dvh] flex-col lg:h-dvh lg:max-h-dvh">
        <div className="border-rule flex items-start justify-between gap-3 border-b p-4 lg:p-6">
          <div className="min-w-0">
            <p className="text-label text-aura font-semibold tracking-wider uppercase">{eyebrow}</p>
            <h2 id={id} className="font-heading text-title text-ink font-bold break-words">
              {title}
            </h2>
          </div>
          <CloseButton onClose={onClose} />
        </div>
        {/* Focusable so keyboard users can scroll long details (axe scrollable-region-focusable). */}
        <div
          role="region"
          aria-labelledby={id}
          tabIndex={0}
          className="focus-visible:outline-action min-h-0 flex-1 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 lg:p-6"
        >
          {children}
        </div>
        {footer ? (
          <div className="border-rule flex justify-end gap-2 border-t p-4 lg:p-6">{footer}</div>
        ) : null}
      </div>
    </Modal>
  );
}

export interface DetailItem {
  readonly label: string;
  readonly value: ReactNode;
  /** Spans both columns (addresses, reasons). */
  readonly wide?: boolean;
}

/** Label/value tiles in two columns, as in the canvas drawers. */
export function DetailGrid({ items }: { readonly items: readonly DetailItem[] }): JSX.Element {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            "rounded-control bg-sheet-alt flex min-w-0 flex-col gap-0.5 px-3 py-2.5",
            item.wide && "sm:col-span-2",
          )}
        >
          <dt className="text-label text-ink-muted">{item.label}</dt>
          <dd className="text-body text-ink font-semibold break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A centred form dialog (create and edit). The submit button stays action blue and shows the
 * busy label while the request runs; the error, if any, is announced.
 */
export function FormDialog({
  open,
  onClose,
  title,
  submitLabel,
  busyLabel,
  busy,
  error,
  onSubmit,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly submitLabel: string;
  readonly busyLabel: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations("Records");
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={id}
      className="bg-sheet text-ink shadow-overlay backdrop:bg-ink/40 rounded-panel m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg p-0"
    >
      <form onSubmit={submit} className="flex max-h-[90dvh] flex-col" noValidate>
        <div className="border-rule flex items-start justify-between gap-3 border-b p-4 lg:px-6">
          <h2 id={id} className="font-heading text-title text-ink font-bold">
            {title}
          </h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:px-6">
          {children}
          {error ? (
            <p role="alert" className="text-record text-seal">
              {error}
            </p>
          ) : null}
        </div>
        <div className="border-rule flex justify-end gap-2 border-t p-4 lg:px-6">
          <Button variant="secondary" className={DESK} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" className={DESK} disabled={busy}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * The destructive confirm ("Cancel KG-20418?"). Nothing in the console hard-deletes: the action
 * cancels, suspends, reverses or holds, and most ask for the reason the audit log keeps.
 */
export function ConfirmDialog(props: ConfirmProps): JSX.Element {
  const id = useId();
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      labelledBy={id}
      className="bg-sheet text-ink shadow-overlay backdrop:bg-ink/40 rounded-panel m-auto w-[calc(100%-2rem)] max-w-md p-0"
    >
      {/* Mounted only while open, so the reason starts empty every time. */}
      <ConfirmForm {...props} titleId={id} />
    </Modal>
  );
}

interface ConfirmProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly busyLabel: string;
  readonly busy: boolean;
  readonly error: string | null;
  /** Ask for a reason (3–500 characters) and pass it to onConfirm. */
  readonly reason?: { readonly label: string; readonly placeholder?: string } | undefined;
  readonly onConfirm: (reason: string) => void;
  /** "safe" for undoing a hold (restore, resume): action blue instead of the red delete look. */
  readonly tone?: "danger" | "safe" | undefined;
  /** The icon beside the title and on the confirm button (defaults to a bin). */
  readonly icon?: ComponentType<{ readonly className?: string }> | undefined;
}

function ConfirmForm({
  onClose,
  title,
  body,
  confirmLabel,
  busyLabel,
  busy,
  error,
  reason,
  onConfirm,
  tone = "danger",
  icon: Icon = Trash2,
  titleId: id,
}: ConfirmProps & { readonly titleId: string }): JSX.Element {
  const t = useTranslations("Records");
  const reasonId = useId();
  const [text, setText] = useState("");
  const tooShort = reason !== undefined && text.trim().length < 3;
  return (
    <form
      className="flex flex-col gap-4 p-5 lg:p-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !tooShort) onConfirm(text.trim());
      }}
    >
      <span
        aria-hidden
        className={cn(
          "rounded-control inline-flex size-11 items-center justify-center",
          tone === "safe" ? "bg-action-wash text-link" : "bg-seal-wash text-seal",
        )}
      >
        <Icon className="size-5" />
      </span>
      <h2 id={id} className="font-heading text-title text-ink font-bold">
        {title}
      </h2>
      <p className="text-body text-ink-muted">{body}</p>
      {reason ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={reasonId} className="text-record text-ink font-medium">
            {reason.label}
          </label>
          <textarea
            id={reasonId}
            required
            minLength={3}
            maxLength={500}
            value={text}
            placeholder={reason.placeholder}
            onChange={(event) => setText(event.target.value)}
            className="rounded-control border-rule-strong bg-sheet text-body text-ink focus-visible:outline-action placeholder:text-ink-faint min-h-24 w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-record text-seal">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" className={DESK} onClick={onClose}>
          {t("keep")}
        </Button>
        <Button
          type="submit"
          variant={tone === "safe" ? "primary" : "destructive"}
          className={DESK}
          disabled={busy || tooShort}
        >
          <Icon aria-hidden className="size-4" />
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </form>
  );
}

/** A short confirmation ("Order KG-20418 cancelled") announced politely, gone after 4 s. */
export function useToast(): { readonly toast: JSX.Element; readonly show: (text: string) => void } {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return undefined;
    const timer = setTimeout(() => setText(null), 4_000);
    return () => clearTimeout(timer);
  }, [text]);
  const show = useCallback((value: string) => setText(value), []);
  const toast = (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-4 z-50 flex justify-center lg:inset-x-auto lg:right-6"
    >
      {text ? (
        <p className="rounded-panel border-aura-ring bg-sheet text-body text-ink shadow-overlay pointer-events-auto inline-flex items-center gap-2 border px-4 py-3 font-semibold">
          <Check aria-hidden className="text-certified size-5" />
          {text}
        </p>
      ) : null}
    </div>
  );
  return { toast, show };
}
