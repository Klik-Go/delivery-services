import { ConsoleRoleCreateSchema, ConsoleRolesQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/roles — built-in and custom roles, the count behind each tab, and the KPIs (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleRolesQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleRoles.list(await getSessionUser(), query.value),
      meta,
    );
  });
}

/** POST /api/admin/console/roles — a custom role built on the admin or coordinator role, with some of its permissions. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ConsoleRoleCreateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleRoles.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
