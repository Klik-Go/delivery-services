import { ValidationError } from "@klikgo/core";
import { StatementMonthSchema } from "@klikgo/types";
import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { jsonError } from "@/server/http/api-response";
import { runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/**
 * GET /api/transactions/statements/:month — the signed-in customer's statement for one Manila
 * month (`YYYY-MM`) as a PDF (Phase 14.9). There is no customer id in the path: the statement is
 * always the caller's own, built on the server.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ month: string }> },
): Promise<Response> {
  return runRoute(request, async (meta) => {
    const month = StatementMonthSchema.safeParse((await context.params).month);
    if (!month.success) {
      return jsonError(
        new ValidationError("Invalid month.", [{ path: "month", message: "Use YYYY-MM" }]),
        meta,
      );
    }
    const container = getContainer();
    const file = await container.statements.download(await getSessionUser(), month.data);
    if (!file.ok) return jsonError(file.error, meta, container.logger);
    return new Response(new Blob([file.value.bytes as Uint8Array<ArrayBuffer>]), {
      status: 200,
      headers: {
        "content-type": file.value.contentType,
        // The file name is built from the validated month only.
        "content-disposition": `attachment; filename="${file.value.fileName}"`,
        "content-length": String(file.value.bytes.byteLength),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-request-id": meta.requestId,
      },
    });
  });
}
