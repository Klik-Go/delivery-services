import { ManualOrderSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { getServerEnv } from "@/server/env";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/orders — a phone order for an existing customer, placed through the normal
 * checkout as that customer (server prices, cash on delivery, their saved address). Audited.
 */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ManualOrderSchema);
    if (!body.ok) return jsonError(body.error, meta);
    const origin = getServerEnv().NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
    const placed = await getContainer().manualOrders.place(await getSessionUser(), body.value, {
      success: (id) => new URL(`/orders/${id}?paid=1`, origin).toString(),
      cancel: (id) => new URL(`/orders/${id}?cancelled=1`, origin).toString(),
    });
    return respond(placed, meta, 201);
  });
}
