import { ValidationError } from "@klikgo/core";
import { ChatSendSchema, ChatThreadQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseChatParams } from "@/server/http/chat-params";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ orderId: string; channel: string }> };

/** GET /api/orders/:orderId/chats/:channel?after=… — one conversation (only newer messages with `after`). */
export async function GET(request: Request, context: Context): Promise<Response> {
  return runRoute(request, async (meta) => {
    const params = parseChatParams(await context.params);
    if (!params.ok) return jsonError(params.error, meta);
    const query = ChatThreadQuerySchema.safeParse({
      after: new URL(request.url).searchParams.get("after") ?? undefined,
    });
    if (!query.success) {
      return jsonError(
        new ValidationError("Invalid time.", [{ path: "after", message: "Not a time" }]),
        meta,
      );
    }
    const after = query.data.after ? new Date(query.data.after) : null;
    const { orderId, channel } = params.value;
    return respond(
      await getContainer().chats.thread(await getSessionUser(), orderId, channel, after),
      meta,
    );
  });
}

/** POST /api/orders/:orderId/chats/:channel — sends one text message. */
export async function POST(request: Request, context: Context): Promise<Response> {
  return runRoute(request, async (meta) => {
    const params = parseChatParams(await context.params);
    if (!params.ok) return jsonError(params.error, meta);
    const body = await parseBody(request, ChatSendSchema);
    if (!body.ok) return jsonError(body.error, meta);
    const { orderId, channel } = params.value;
    return respond(
      await getContainer().chats.send(await getSessionUser(), orderId, channel, body.value.body),
      meta,
      201,
    );
  });
}
