import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { JSX } from "react";
import { FormError } from "@/components/auth/form-error";
import { OwnerSalesPanel } from "@/components/merchant/owner-sales";
import { SurfaceShell } from "@/components/surface-shell";
import { requireSurface } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { currentStoreId } from "@/server/merchant/current-store";

export const dynamic = "force-dynamic";

/** The owner's Klik Go sales across their stores (Phase 15.2; owners only, branch staff never). */
export default async function MerchantSalesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const user = await requireSurface("merchant", "/merchant/sales");
  const t = await getTranslations("Merchant");
  const storeId = await currentStoreId(user, (await searchParams).store);
  const owner = getContainer().authz.ownedMerchantIdsOf(user).length > 0;
  return (
    <SurfaceShell title={t("sales.title")} lead={t("sales.lead")} who={user.email ?? user.id}>
      <Link
        href={`/merchant${storeId ? `?store=${storeId}` : ""}`}
        className="text-link self-start font-semibold underline"
      >
        ← {t("back")}
      </Link>
      {owner ? <OwnerSalesPanel /> : <FormError message={t("sales.ownerOnly")} />}
    </SurfaceShell>
  );
}
