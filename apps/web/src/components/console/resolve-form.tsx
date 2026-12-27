"use client";

import { Button, cn } from "@klikgo/ui";
import { Check } from "lucide-react";
import { useId, useState, type JSX } from "react";
import { DESK } from "./records/record-kit";

/** The note a person writes before closing a message or a low rating (3–300 characters). */
export function ResolveForm({
  label,
  hint,
  submitLabel,
  busy,
  onSubmit,
}: {
  readonly label: string;
  readonly hint: string;
  readonly submitLabel: string;
  readonly busy: boolean;
  readonly onSubmit: (note: string) => Promise<void>;
}): JSX.Element {
  const id = useId();
  const [note, setNote] = useState("");
  const tooShort = note.trim().length < 3;
  return (
    <form
      className="rounded-control border-rule flex flex-col gap-3 border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !tooShort) void onSubmit(note.trim());
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-record text-ink font-semibold">
          {label}
        </label>
        <textarea
          id={id}
          required
          minLength={3}
          maxLength={300}
          value={note}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setNote(event.target.value)}
          className="rounded-control border-rule-strong bg-sheet text-body text-ink focus-visible:outline-action placeholder:text-ink-faint min-h-24 w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <p id={`${id}-hint`} className="text-label text-ink-muted">
          {hint}
        </p>
      </div>
      <Button type="submit" className={cn(DESK, "self-end")} disabled={busy || tooShort}>
        <Check aria-hidden className="size-4" />
        {submitLabel}
      </Button>
    </form>
  );
}
