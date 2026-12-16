import { LedgerAdjustmentSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/sales/adjustments — credit or charge a store or rider through the ledger. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, LedgerAdjustmentSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().ledgerAdjustments.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
