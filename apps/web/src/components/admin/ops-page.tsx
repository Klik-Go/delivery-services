import type { SessionUser } from "@klikgo/core";
import { MagicRings } from "@klikgo/ui";
import { getTranslations } from "next-intl/server";
import type { JSX, ReactNode } from "react";
import { requireSurface } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { ConsoleNav } from "./console-nav";

/** Frame for every console page: desk masthead + index rail, then the page's content. */
export async function OpsPage({
  path,
  title,
  lead,
  rings = false,
  children,
}: {
  readonly path: string;
  readonly title: string;
  readonly lead: string;
  /** Overview pages only: the MagicRings field behind the page heading. */
  readonly rings?: boolean;
  readonly children: (context: { user: SessionUser; isAdmin: boolean }) => ReactNode;
}): Promise<JSX.Element> {
  const user = await requireSurface("admin", path);
  const isAdmin = getContainer().authz.can(user, { type: "ops.platform" });
  const [tHome, tBoard] = await Promise.all([
    getTranslations("Home"),
    getTranslations("Ops.board"),
  ]);
  return (
    <ConsoleNav isAdmin={isAdmin} title={title} signOutLabel={tHome("signOut")}>
      <div className="flex flex-col gap-4">
        {rings ? (
          <div className="rounded-panel border-rule bg-sheet shadow-panel relative isolate overflow-hidden border px-5 py-6">
            {/* Rings live in the right part of the band so the heading never sits on them. */}
            <div className="absolute inset-y-0 right-0 -z-10 hidden w-2/5 sm:block">
              <MagicRings
                ringCount={7}
                motion="ripple"
                glow={1}
                baseRadius={0.22}
                radiusStep={0.09}
                parallax={0.05}
                hoverScale={1.2}
              />
            </div>
            <div className="flex flex-col gap-1 sm:max-w-[58%]">
              <p className="text-label text-aura uppercase">{tBoard("eyebrow")}</p>
              <h1 className="text-document text-ink">{title}</h1>
              <p className="text-body text-ink-muted">{lead}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <h1 className="text-document text-ink">{title}</h1>
            <p className="text-body text-ink-muted">{lead}</p>
          </div>
        )}
        {children({ user, isAdmin })}
      </div>
    </ConsoleNav>
  );
}
