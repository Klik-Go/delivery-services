import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { ZoneEditor } from "@/components/admin/zone-editor";

export const dynamic = "force-dynamic";

/**
 * The zone editor behind Allowed areas: outline, fee rules, radius and coordinator, one zone at a
 * time (`?zone=<id>` opens that zone).
 */
export default async function AdminZonesManagePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ zone?: string | string[] }>;
}): Promise<JSX.Element> {
  const [t, { zone }] = await Promise.all([getTranslations("Ops.zones"), searchParams]);
  return (
    <OpsPage path="/admin/zones/manage" title={t("title")} lead={t("lead")}>
      {({ isAdmin }) => (
        <ZoneEditor isAdmin={isAdmin} initialZoneId={typeof zone === "string" ? zone : null} />
      )}
    </OpsPage>
  );
}
