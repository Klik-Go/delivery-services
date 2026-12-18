import { ReverseAdjustmentSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/sales/adjustments/:adjustmentId/reverse — the ledger never deletes, so
 * "delete" posts the opposite adjustment, once.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ adjustmentId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, ReverseAdjustmentSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().ledgerAdjustments.reverse(
        await getSessionUser(),
        ids.value.adjustmentId,
        body.value.reason,
      ),
      meta,
      201,
    );
  });
}
