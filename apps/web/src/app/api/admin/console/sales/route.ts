import { ConsoleSalesQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/sales — sales and ledger adjustments (admins): one page, the count behind each tab, and the KPIs. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleSalesQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleSales.list(await getSessionUser(), query.value),
      meta,
    );
  });
}
