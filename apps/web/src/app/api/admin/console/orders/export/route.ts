import { ConsoleOrdersQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { csvResponse } from "@/server/http/csv-response";
import { parseQuery } from "@/server/http/parse-query";
import { runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/orders/export — the current tab and filters as CSV (audited). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleOrdersQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return csvResponse(
      await getContainer().consoleOrders.exportCsv(await getSessionUser(), query.value),
      meta,
    );
  });
}
