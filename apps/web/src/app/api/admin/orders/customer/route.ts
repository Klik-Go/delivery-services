import { ManualOrderCustomerQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/orders/customer?phone= — the customer and saved addresses for a phone order. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ManualOrderCustomerQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().manualOrders.customer(await getSessionUser(), query.value.phone),
      meta,
    );
  });
}
