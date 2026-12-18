import { SupportResolveSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/admin/support/:messageId/resolve — closes a support message with what was done (audited). */
export async function POST(
  request: Request,
  context: { params: Promise<{ messageId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, SupportResolveSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().support.resolve(
        await getSessionUser(),
        ids.value.messageId,
        body.value.resolution,
      ),
      meta,
    );
  });
}
