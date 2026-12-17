import { ValidationError } from "@klikgo/core";
import { TransactionQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/transactions?filter=… — six months of the customer's payments, refunds and savings. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = TransactionQuerySchema.safeParse({
      filter: new URL(request.url).searchParams.get("filter") ?? undefined,
    });
    if (!query.success) {
      return jsonError(
        new ValidationError("Invalid filter.", [{ path: "filter", message: "Unknown filter" }]),
        meta,
      );
    }
    return respond(
      await getContainer().transactions.history(await getSessionUser(), query.data.filter),
      meta,
    );
  });
}
