import { cn } from "@klikgo/ui";
import type { JSX, ReactNode } from "react";

const TONES = {
  neutral: { panel: "bg-sheet border-rule", icon: "bg-aura-wash text-aura" },
  awaiting: { panel: "bg-awaiting-wash border-awaiting/30", icon: "bg-sheet text-awaiting" },
  seal: { panel: "bg-seal-wash border-seal/30", icon: "bg-sheet text-seal" },
} as const;

/**
 * One empty, error or offline state in the customer app: an icon tile, one sentence of what
 * happened, one line of what to do, and at most one action (docs/REDESIGN.md, every screen has
 * loading, empty, error and offline states). The tone colours the panel, never the button.
 */
export function StatePanel({
  icon,
  title,
  lead,
  action,
  tone = "neutral",
  headingLevel = 2,
  className,
  testId,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly lead?: string | undefined;
  readonly action?: ReactNode;
  readonly tone?: keyof typeof TONES;
  readonly headingLevel?: 2 | 3;
  readonly className?: string | undefined;
  readonly testId?: string | undefined;
}): JSX.Element {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div
      className={cn(
        "rounded-panel shadow-panel flex flex-col items-center gap-3 border px-5 py-8 text-center",
        TONES[tone].panel,
        className,
      )}
      data-testid={testId}
    >
      <span
        aria-hidden
        className={cn(
          "rounded-panel grid size-12 place-items-center [&_svg]:size-6",
          TONES[tone].icon,
        )}
      >
        {icon}
      </span>
      <Heading className="text-title text-ink">{title}</Heading>
      {lead ? <p className="text-body text-ink-muted max-w-prose">{lead}</p> : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

/** A section heading with an optional link on the right ("See all"). */
export function SectionHeading({
  id,
  title,
  action,
}: {
  readonly id: string;
  readonly title: string;
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-title text-ink font-heading">
        {title}
      </h2>
      {action}
    </div>
  );
}
