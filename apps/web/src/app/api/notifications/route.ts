import { ValidationError } from "@klikgo/core";
import { InboxQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/notifications?before=… — the signed-in person's inbox, newest first, and the unread count. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = InboxQuerySchema.safeParse({
      before: new URL(request.url).searchParams.get("before") ?? undefined,
    });
    if (!query.success) {
      return jsonError(
        new ValidationError("Invalid page.", [{ path: "before", message: "Not a time" }]),
        meta,
      );
    }
    const before = query.data.before ? new Date(query.data.before) : null;
    return respond(await getContainer().inbox.page(await getSessionUser(), before), meta);
  });
}
