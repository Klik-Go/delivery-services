import { InboxReadSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/notifications/read — marks the named messages, or every one, read. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, InboxReadSchema);
    if (!body.ok) return jsonError(body.error, meta);
    const which = "all" in body.value ? "all" : body.value.ids;
    return respond(await getContainer().inbox.markRead(await getSessionUser(), which), meta);
  });
}
