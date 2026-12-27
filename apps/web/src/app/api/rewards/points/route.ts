import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * GET /api/rewards/points — the signed-in customer's points and tier (Phase 14.10). Answers
 * 404 until an admin turns on "Launch points", so nothing shows points before then.
 */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) =>
    respond(await getContainer().points.forCustomer(await getSessionUser()), meta),
  );
}
