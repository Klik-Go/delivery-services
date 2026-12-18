import { AreaUpdateSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseIds, respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** PATCH /api/admin/console/areas/:zoneId — names, fees, radius or launch day (admins). */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ zoneId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const body = await parseBody(request, AreaUpdateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleAreas.update(
        await getSessionUser(),
        ids.value.zoneId,
        body.value,
      ),
      meta,
    );
  });
}
