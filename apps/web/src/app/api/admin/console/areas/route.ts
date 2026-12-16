import { AreaCreateSchema, ConsoleAreasQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/areas — the person's areas with fees and who serves them, the count behind each tab, and the KPIs. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleAreasQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleAreas.list(await getSessionUser(), query.value),
      meta,
    );
  });
}

/** POST /api/admin/console/areas — a new area with its outline, fees and launch state (admins). */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, AreaCreateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleAreas.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
