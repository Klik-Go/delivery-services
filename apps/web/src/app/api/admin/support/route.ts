import { ValidationError } from "@klikgo/core";
import { SupportInboxQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/support?status=open|resolved — support messages in the person's zones. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = SupportInboxQuerySchema.safeParse({
      status: new URL(request.url).searchParams.get("status") ?? undefined,
    });
    if (!query.success) return jsonError(new ValidationError("Unknown list."), meta);
    return respond(
      await getContainer().support.inbox(await getSessionUser(), query.data.status),
      meta,
    );
  });
}
