import { ConsoleLogsQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/logs — the activity log for a date range, the count behind each tab, and today's KPIs (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleLogsQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleLogs.list(await getSessionUser(), query.value),
      meta,
    );
  });
}
