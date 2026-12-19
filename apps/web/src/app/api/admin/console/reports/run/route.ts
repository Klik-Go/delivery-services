import { ReportRunNowSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/console/reports/run — make a report now for chosen days; the answer names the file to download. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ReportRunNowSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleReports.runNow(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
