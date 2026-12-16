import type { SessionUser } from "@klikgo/core";
import type { JSX, ReactNode } from "react";
import { ConsoleShell, type ConsoleViewer } from "@/components/console/console-shell";
import { requireSurface } from "@/server/auth/guards";
import { getContainer } from "@/server/container";

/** Who is signed in, for the console's user card (falls back to the role alone). */
async function consoleViewer(user: SessionUser, isAdmin: boolean): Promise<ConsoleViewer> {
  const viewer = await getContainer().consoleOverview.viewer(user);
  return viewer.ok ? viewer.value : { name: null, role: isAdmin ? "admin" : "coordinator" };
}

/** Frame for every console page: the console shell, then the page heading and content. */
export async function OpsPage({
  path,
  title,
  lead,
  heading = true,
  children,
}: {
  readonly path: string;
  readonly title: string;
  readonly lead: string;
  /** False when the page draws its own heading (the overview's hero). */
  readonly heading?: boolean;
  readonly children: (context: { user: SessionUser; isAdmin: boolean }) => ReactNode;
}): Promise<JSX.Element> {
  const user = await requireSurface("admin", path);
  const isAdmin = getContainer().authz.can(user, { type: "ops.platform" });
  const viewer = await consoleViewer(user, isAdmin);
  return (
    <ConsoleShell title={title} isAdmin={isAdmin} viewer={viewer}>
      <div className="flex flex-col gap-4 lg:gap-6">
        {heading ? (
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-document text-ink font-bold">{title}</h1>
            <p className="text-body text-ink-muted max-w-prose">{lead}</p>
          </div>
        ) : null}
        {children({ user, isAdmin })}
      </div>
    </ConsoleShell>
  );
}
