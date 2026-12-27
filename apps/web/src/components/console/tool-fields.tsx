"use client";

import { useId, type InputHTMLAttributes, type JSX } from "react";

/** The console's text input look (the same classes as the records forms). */
export const TOOL_INPUT =
  "rounded-control border-rule-strong bg-sheet text-body text-ink h-tap lg:h-control w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action placeholder:text-ink-faint aria-invalid:border-seal";

/** A labelled input with an optional hint under it, for the tool pages' forms. */
export function ToolField({
  label,
  hint,
  value,
  onValue,
  ...input
}: {
  readonly label: string;
  readonly hint?: string | undefined;
  readonly value: string;
  readonly onValue: (value: string) => void;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "id" | "className"
>): JSX.Element {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-record text-ink font-medium">
        {label}
      </label>
      <input
        {...input}
        id={id}
        value={value}
        autoComplete="off"
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onValue(event.target.value)}
        className={TOOL_INPUT}
      />
      {hint ? (
        <p id={hintId} className="text-label text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
