import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { OpsPage } from "@/components/admin/ops-page";
import { TagsRecords } from "@/components/console/tags-records";

export const dynamic = "force-dynamic";

/** Admin canvas "Product tags": the tags behind customer search, filters and badges (admins). */
export default async function AdminTagsPage(): Promise<JSX.Element> {
  const [t, tSurfaces] = await Promise.all([
    getTranslations("ConsoleTags"),
    getTranslations("Surfaces"),
  ]);
  return (
    <OpsPage path="/admin/tags" title={t("title")} lead={t("lead")} heading={false}>
      {({ isAdmin }) =>
        isAdmin ? <TagsRecords /> : <p className="text-ink">{tSurfaces("forbiddenLead")}</p>
      }
    </OpsPage>
  );
}
