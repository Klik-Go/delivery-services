import { SupportSendSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/support/messages — the Get help form's order choices and the customer's earlier messages. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) =>
    respond(await getContainer().support.form(await getSessionUser()), meta),
  );
}

/** POST /api/support/messages — sends one message to KlikGo support (rate limited). */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, SupportSendSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().support.send(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
