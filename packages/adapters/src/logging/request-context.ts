import { AsyncLocalStorage } from "node:async_hooks";

/** What every log line of one request should carry, and what the request may share. */
export interface RequestContext {
  readonly requestId: string;
  /** The caller's IP (best effort), stored with audit log rows. */
  readonly ip?: string;
  /** Values computed once per request (the signed-in user). */
  readonly memo?: Map<string, Promise<unknown>>;
}

const storage = new AsyncLocalStorage<RequestContext>();

/**
 * Runs `work` with the request id available to every log line written during it, including from
 * services deep in packages/core that never see the request (they log through the Logger port).
 */
export function runWithRequestContext<T>(context: RequestContext, work: () => T): T {
  return storage.run(context, work);
}

/** The current request's id, if any. */
export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

/** The current request's client IP, if known. */
export function currentClientIp(): string | undefined {
  return storage.getStore()?.ip;
}

/**
 * Computes `work` once per request (by key) when the request carries a memo, otherwise every
 * time. Used for the signed-in user, which the console gate and the route handler both read.
 */
export function requestMemo<T>(key: string, work: () => Promise<T>): Promise<T> {
  const memo = storage.getStore()?.memo;
  if (!memo) return work();
  const known = memo.get(key) as Promise<T> | undefined;
  if (known) return known;
  const value = work();
  memo.set(key, value);
  return value;
}
