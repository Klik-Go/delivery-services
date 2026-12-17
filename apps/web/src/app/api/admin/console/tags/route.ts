import { ConsoleTagsQuerySchema, ProductTagCreateSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { parseQuery } from "@/server/http/parse-query";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/tags — product tags with usage counts, the count behind each tab, and the KPIs (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleTagsQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return respond(
      await getContainer().consoleTags.list(await getSessionUser(), query.value),
      meta,
    );
  });
}

/** POST /api/admin/console/tags — a new product tag (the slug comes from the name when left out). */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ProductTagCreateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleTags.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
