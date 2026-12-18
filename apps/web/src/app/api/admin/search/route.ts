import { ConsoleSearchQuerySchema } from "@klikgo/types";
import { ValidationError } from "@klikgo/core";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/search?q= — the console's global search (orders, people, merchants, codes). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const parsed = ConsoleSearchQuerySchema.safeParse({
      q: new URL(request.url).searchParams.get("q") ?? "",
    });
    if (!parsed.success) return jsonError(new ValidationError("Invalid search."), meta);
    return respond(
      await getContainer().consoleSearch.search(await getSessionUser(), parsed.data.q),
      meta,
    );
  });
}
