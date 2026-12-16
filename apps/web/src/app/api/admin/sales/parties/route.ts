import { AdjustmentPartyQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/sales/parties?type=merchant|rider&q= — who an adjustment can go to. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), AdjustmentPartyQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().ledgerAdjustments.parties(
        await getSessionUser(),
        query.value.type,
        query.value.q,
      ),
      meta,
    );
  });
}
