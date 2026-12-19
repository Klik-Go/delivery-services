import { ConsoleReportsQuerySchema, ReportScheduleCreateSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/reports — scheduled reports, the count behind each tab, and the KPIs (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleReportsQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleReports.list(await getSessionUser(), query.value),
      meta,
    );
  });
}

/** POST /api/admin/console/reports — schedule a report: what, how often, which area, who gets it. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ReportScheduleCreateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleReports.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
