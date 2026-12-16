import { getSessionUser } from "@/server/auth/session";
import { getContainer } from "@/server/container";
import { ValidationError } from "@klikgo/core";
import { ConsoleRiderCreateSchema } from "@klikgo/types";
import { z } from "zod";
import { jsonError } from "@/server/http/api-response";
import { parseBody } from "@/server/http/parse-body";
import { respond, runRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

const Filter = z.enum(["pending", "active", "suspended", "coaching"]).default("pending");

/** GET /api/admin/riders?filter=pending|active|suspended|coaching — riders in the person's zones. */
export async function GET(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const filter = Filter.safeParse(new URL(request.url).searchParams.get("filter") ?? undefined);
    if (!filter.success) return jsonError(new ValidationError("Unknown list."), meta);
    return respond(await getContainer().riderAdmin.list(await getSessionUser(), filter.data), meta);
  });
}

/**
 * POST /api/admin/riders — registers a person who already signed in to the rider app as an
 * applicant (pending KYC). They still upload and pass their documents before riding.
 */
export async function POST(request: Request): Promise<Response> {
  return runRoute(request, async (meta) => {
    const body = await parseBody(request, ConsoleRiderCreateSchema);
    if (!body.ok) return jsonError(body.error, meta);
    return respond(
      await getContainer().consoleRiders.create(await getSessionUser(), body.value),
      meta,
      201,
    );
  });
}
