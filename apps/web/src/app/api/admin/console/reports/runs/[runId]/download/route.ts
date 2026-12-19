import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { parseIds, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/console/reports/runs/:runId/download — a report file from the private bucket,
 * streamed through the BFF so access is checked and every download is audited.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ runId: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const ids = parseIds(await context.params);
    if (!ids.ok) return jsonError(ids.error, meta);
    const container = getContainer();
    const file = await container.consoleReports.download(await getSessionUser(), ids.value.runId);
    if (!file.ok) return jsonError(file.error, meta, container.logger);
    const safeName = file.value.fileName.replace(/[^A-Za-z0-9._-]/g, "_");
    return new Response(new Blob([file.value.bytes as Uint8Array<ArrayBuffer>]), {
      status: 200,
      headers: {
        "content-type": file.value.contentType,
        "content-disposition": `attachment; filename="${safeName}"`,
        "content-length": String(file.value.bytes.byteLength),
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-request-id": meta.requestId,
      },
    });
  });
}
