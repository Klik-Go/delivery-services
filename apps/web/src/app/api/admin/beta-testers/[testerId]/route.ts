import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/admin/beta-testers/:testerId — takes a number off the beta list (audited). The
 * customer's account and orders stay; the number can be added again.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ testerId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    return respond(
      await getContainer().betaTesters.remove(await getSessionUser(), ids.value.testerId),
      meta,
    );
  });
}
