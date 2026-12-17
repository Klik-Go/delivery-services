import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/promos/:promoId/activity — the code's latest changes, with who made them and why. */
export async function GET(
  request: Request,
  context: { params: Promise<{ promoId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    return respond(
      await getContainer().consolePromos.activity(await getSessionUser(), ids.value.promoId),
      meta,
    );
  });
}
