import { RiderProfileUpdateSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/riders/:riderId — the application with its document checklist. */
export async function GET(
  request: Request,
  context: { params: Promise<{ riderId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    return respond(
      await getContainer().riderAdmin.rider(await getSessionUser(), ids.value.riderId),
      meta,
    );
  });
}

/** PATCH /api/admin/riders/:riderId — vehicle, plate or zone (audited; no zone move mid-delivery). */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ riderId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, RiderProfileUpdateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleRiders.update(
        await getSessionUser(),
        ids.value.riderId,
        body.value,
      ),
      meta,
    );
  });
}
