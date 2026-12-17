import { ConsoleLogsQuerySchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { csvResponse } from "@/server/http/csv-response";
import { parseQuery } from "@/server/http/parse-query";
import { runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** GET /api/admin/console/logs/export — the filtered activity log as CSV (the download is itself logged). */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const query = parseQuery(new URL(request.url), ConsoleLogsQuerySchema);
    if (!query.ok) return jsonError(query.error, meta);
    return csvResponse(
      await getContainer().consoleLogs.exportCsv(await getSessionUser(), query.value),
      meta,
    );
  });
}
