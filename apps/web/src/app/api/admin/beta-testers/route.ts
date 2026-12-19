import { BetaTesterAddSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/beta-testers — the beta list, its switch and customers not on it (admins). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) =>
    respond(await getContainer().betaTesters.overview(await getSessionUser()), meta),
  );
}

/** POST /api/admin/beta-testers — adds a number to the beta list ({ phone, note? }; audited). */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, BetaTesterAddSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().betaTesters.add(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
