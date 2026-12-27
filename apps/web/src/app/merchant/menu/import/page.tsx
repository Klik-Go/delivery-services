import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { MenuImport } from "@/components/merchant/menu-import";
import { SurfaceShell } from "@/components/surface-shell";
import { StoreSwitcher } from "@/components/merchant/store-switcher";
import { requireSurface } from "@/server/auth/guards";
import { currentStoreId } from "@/server/merchant/current-store";

/** AI menu import: photo → drafts → merchant review → saved (never without review). */
export default async function MenuImportPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const user = await requireSurface("merchant", "/merchant/menu/import");
  const [t, tMenu] = await Promise.all([getTranslations("MenuImport"), getTranslations("Menu")]);
  const storeId = await currentStoreId(user, (await searchParams).store);
  return (
    <SurfaceShell title={t("title")} lead={t("lead")} who={user.email ?? user.id}>
      <Link
        href={`/merchant/menu${storeId ? `?store=${storeId}` : ""}`}
        className="text-link self-start font-semibold underline"
      >
        ← {tMenu("title")}
      </Link>
      {storeId ? <StoreSwitcher currentStoreId={storeId} /> : null}
      {storeId ? <MenuImport merchantId={storeId} /> : <FormError message={t("failed")} />}
    </SurfaceShell>
  );
}
