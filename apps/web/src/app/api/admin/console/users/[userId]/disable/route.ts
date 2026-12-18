import { ConsoleUserReasonSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/console/users/:userId/disable — ends the person's access everywhere on their next request (never deleted). */
export async function POST(
  request: Request,
  context: { params: Promise<{ userId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, ConsoleUserReasonSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleUsers.disable(
        await getSessionUser(),
        ids.value.userId,
        body.value.reason,
      ),
      meta,
    );
  });
}
