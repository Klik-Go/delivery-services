import "server-only";
import { runWithRequestContext } from "@klikgo/adapters";
import { ValidationError, type AppError, type Result } from "@klikgo/core";
import type { ApiMeta } from "@klikgo/types";
import { z } from "zod";
import { consoleGate } from "../admin/console-gate";
import { getContainer } from "../container";
import { jsonError, jsonOk } from "./api-response";
import { clientIp } from "./client-ip";
import { metaFor } from "./route-context";

/**
 * Runs a route handler with the request's meta and turns anything unexpected into the generic 500
 * envelope (logged with the request id), so handlers only contain the happy path. /api/admin
 * requests pass the console gate first (the route's console permission).
 */
export async function runRoute(
  request: Request,
  handler: (meta: ApiMeta) => Promise<Response>,
): Promise<Response> {
  const meta = metaFor(request);
  // Every log line written while this request runs carries its id, services included.
  const context = { requestId: meta.requestId, ip: clientIp(request.headers), memo: new Map() };
  return runWithRequestContext(context, async () => {
    try {
      const refused = await consoleGate(request);
      if (refused) return jsonError(refused, meta, getContainer().logger);
      return await handler(meta);
    } catch (error) {
      return jsonError(error, meta, getContainer().logger);
    }
  });
}

/** The `{ data }` envelope for a successful Result, or the mapped error. */
export function respond<T>(result: Result<T, AppError>, meta: ApiMeta, status = 200): Response {
  return result.ok
    ? jsonOk(result.value ?? null, meta, status)
    : jsonError(result.error, meta, getContainer().logger);
}

const IdSchema = z.uuid();

/** Validates route-segment ids (uuids) before they reach a service. */
export function parseIds<P extends Record<string, string>>(params: P): Result<P, ValidationError> {
  for (const [name, value] of Object.entries<string>(params)) {
    if (!IdSchema.safeParse(value).success)
      return {
        ok: false,
        error: new ValidationError(`Invalid ${name}.`, [{ path: name, message: "Not an id" }]),
      };
  }
  return { ok: true, value: params };
}
