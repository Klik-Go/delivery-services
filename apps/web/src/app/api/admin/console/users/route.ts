import { ConsoleUserInviteSchema, ConsoleUsersQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/users — everyone who can sign in to a staff tool, the count behind each tab, and the KPIs (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleUsersQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleUsers.list(await getSessionUser(), query.value),
      meta,
    );
  });
}

/** POST /api/admin/console/users — invites someone to a staff role and returns their one-time link. */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ConsoleUserInviteSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleUsers.invite(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
