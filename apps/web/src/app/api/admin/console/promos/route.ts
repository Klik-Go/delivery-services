import { ConsolePromosQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/promos — campaign codes with use, cost and status, the count behind each tab, and the KPIs (admins). New codes: POST /api/admin/promos. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsolePromosQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consolePromos.list(await getSessionUser(), query.value),
      meta,
    );
  });
}
