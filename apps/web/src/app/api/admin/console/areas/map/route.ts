import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/areas/map — every area the person may see, with its outline and status. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    return respond(await getContainer().consoleAreas.outlines(await getSessionUser()), meta);
  });
}
