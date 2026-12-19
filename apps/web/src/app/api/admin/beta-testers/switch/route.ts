import { BetaListSwitchSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** PUT /api/admin/beta-testers/switch — only listed numbers may use the test code ({ enabled }). */
export async function PUT(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, BetaListSwitchSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().betaTesters.setListOnly(await getSessionUser(), body.value.enabled),
      meta,
    );
  });
}
