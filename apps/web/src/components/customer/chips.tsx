import { cn } from "@klikgo/ui";
import type { JSX, ReactNode } from "react";

/**
 * One choice chip in the customer app (filters, tabs inside a screen, tips). The chosen chip sits
 * in the soft purple pill: purple marks state, never a button fill (docs/REDESIGN.md 14.3).
 */
export function Chip({
  selected,
  onClick,
  children,
  role = "radio",
  testId,
  className,
}: {
  readonly selected: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
  /** `radio` inside a radiogroup (one choice), `checkbox` for an on/off filter, `button` for a shortcut. */
  readonly role?: "radio" | "checkbox" | "button";
  readonly testId?: string | undefined;
  readonly className?: string | undefined;
}): JSX.Element {
  return (
    <button
      type="button"
      role={role === "button" ? undefined : role}
      aria-checked={role === "button" ? undefined : selected}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "min-h-tap text-record inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 font-medium transition-colors",
        selected
          ? "border-aura-ring bg-aura-wash text-aura-strong"
          : "border-rule bg-sheet text-ink hover:border-aura-ring",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Initials tile for a store or person when there is no photo ("Lola's Kitchen" → "LK"). */
export function Initials({
  name,
  className,
}: {
  readonly name: string;
  readonly className?: string | undefined;
}): JSX.Element {
  const letters = name
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden
      className={cn(
        "bg-aura-wash text-aura-strong rounded-control grid size-11 shrink-0 place-items-center font-semibold",
        className,
      )}
    >
      {letters || "KG"}
    </span>
  );
}
