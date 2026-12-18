import { ConsoleReasonSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/console/promos/:promoId/pause — stops new orders using the code (undone by resume). */
export async function POST(
  request: Request,
  context: { params: Promise<{ promoId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, ConsoleReasonSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consolePromos.pause(
        await getSessionUser(),
        ids.value.promoId,
        body.value.reason,
      ),
      meta,
    );
  });
}
