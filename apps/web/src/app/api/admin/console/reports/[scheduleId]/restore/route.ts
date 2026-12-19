import { ConsoleReasonSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/console/reports/:scheduleId/restore — puts a stopped scheduled report back on its schedule. */
export async function POST(
  request: Request,
  context: { params: Promise<{ scheduleId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, ConsoleReasonSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleReports.restore(
        await getSessionUser(),
        ids.value.scheduleId,
        body.value.reason,
      ),
      meta,
    );
  });
}
