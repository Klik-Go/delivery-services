import type { CallTarget, ChatSide } from "@klikgo/types";
import type { IRateLimiter, RateLimitRule } from "../auth/ports";
import type { SessionUser } from "../auth/session-user";
import type { Logger } from "../ports/logger";
import {
  ConflictError,
  NotFoundError,
  RateLimitedError,
  ServiceUnavailableError,
  UnauthorizedError,
  type AppError,
} from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { RIDER_HOLDS_JOB } from "./chat-service";
import type { ICallBridge, ICallDirectory, ICallLog, IChatRepository } from "./ports";

/** Calls one person may ask for in ten minutes (each one rings two phones). */
export const CALL_LIMIT: RateLimitRule = { limit: 6, windowSeconds: 600 };

/** What the app shows after asking for a call. */
export interface CallStarted {
  /** Klik Go rings the caller first, then connects them; neither sees the other's number. */
  readonly status: "connecting";
}

type CallSide = Extract<ChatSide, "customer" | "rider">;

/**
 * Private calls between a customer and the rider delivering their order (docs/REDESIGN.md
 * Phase 14.4, BUILD_PLAN "masked calls"). Only while the rider holds the job. The calling
 * provider rings the caller and connects them through a Klik Go number, so neither person sees
 * the other's number. Numbers are read only to hand to the provider: never returned, logged or
 * stored with the call record.
 */
export class CallService {
  constructor(
    private readonly deps: {
      chats: IChatRepository;
      directory: ICallDirectory;
      bridge: ICallBridge;
      log: ICallLog;
      limiter: IRateLimiter;
      logger: Logger;
    },
  ) {}

  async request(
    user: SessionUser | null,
    orderId: string,
    to: CallTarget,
  ): Promise<Result<CallStarted, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const facts = await this.deps.chats.facts(orderId);
    const callerSide: CallSide | null = !facts
      ? null
      : to === "rider" && user.id === facts.customerId && facts.rider
        ? "customer"
        : to === "customer" && facts.rider && user.id === facts.rider.userId
          ? "rider"
          : null;
    if (!facts || !callerSide) return err(new NotFoundError("Order", orderId));
    if (!RIDER_HOLDS_JOB.includes(facts.status)) {
      return err(new ConflictError("Calls work only while a rider is delivering the order."));
    }
    const decision = await this.deps.limiter.hit(`call:${user.id}`, CALL_LIMIT);
    if (!decision.allowed) {
      return err(
        new RateLimitedError(
          "You've asked for several calls. Send a chat message, or try again in a few minutes.",
          decision.retryAfterSeconds,
        ),
      );
    }
    const calleeSide: CallSide = callerSide === "customer" ? "rider" : "customer";
    const numbers = await this.deps.directory.numbers(orderId);
    const from = numbers[callerSide];
    const toNumber = numbers[calleeSide];
    const record = { orderId, callerId: user.id, callerSide, calleeSide };
    if (!from || !toNumber) {
      await this.deps.log.record({ ...record, status: "failed", providerRef: null });
      return err(
        new ServiceUnavailableError(
          "We can't place this call right now. Send a chat message instead.",
        ),
      );
    }
    const placed = await this.deps.bridge.connect({ orderId, from, to: toNumber });
    if (!placed.ok) {
      const unavailable = placed.error.code === "UNAVAILABLE";
      await this.deps.log.record({
        ...record,
        status: unavailable ? "unavailable" : "failed",
        providerRef: null,
      });
      if (!unavailable) {
        this.deps.logger.warn("call.failed", { orderId, code: placed.error.code });
      }
      return err(
        unavailable
          ? placed.error
          : new ServiceUnavailableError(
              "The call didn't go through. Try again, or send a chat message.",
            ),
      );
    }
    await this.deps.log.record({
      ...record,
      status: "connecting",
      providerRef: placed.value.providerRef,
    });
    return ok({ status: "connecting" });
  }
}
