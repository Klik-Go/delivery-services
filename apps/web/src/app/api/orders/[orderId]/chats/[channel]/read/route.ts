import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseChatParams } from "@/server/http/chat-params";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** POST /api/orders/:orderId/chats/:channel/read — marks the conversation read up to now. */
export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string; channel: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const params = parseChatParams(await context.params);
    if (!params.ok) return jsonError(params.error, meta);
    const { orderId, channel } = params.value;
    return respond(
      await getContainer().chats.markRead(await getSessionUser(), orderId, channel),
      meta,
    );
  });
}
