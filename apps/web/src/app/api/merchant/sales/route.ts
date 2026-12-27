import { OwnerSalesQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/merchant/sales?period=&from=&to=&store= — a store owner's Klik Go sales (owners only). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), OwnerSalesQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().ownerSales.sales(await getSessionUser(), query.value),
      meta,
    );
  });
}
