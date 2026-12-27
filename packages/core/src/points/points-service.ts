import type { SessionUser } from "../auth/session-user";
import type { ConsoleAccess } from "../ops/console-access";
import type { Logger } from "../ports/logger";
import { NotFoundError, UnauthorizedError, type AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { err, ok, type Result } from "../shared/result";
import type {
  IPointsLedger,
  IPointsReader,
  IPointsSettings,
  PointsSettings,
  PointsTier,
  PointsTotals,
} from "./ports";

/** Points for an order: whole points of item subtotal, rounded down (₱95 at ₱10 a point = 9). */
export function pointsForSubtotal(subtotal: Centavos, centavosPerPoint: number): number {
  if (subtotal <= 0 || centavosPerPoint <= 0) return 0;
  return Math.floor(subtotal / centavosPerPoint);
}

/**
 * Points a refund takes back, in proportion to the money refunded. Worked out on the running
 * total of refunds so that partial refunds adding up to the whole payment take back exactly
 * what the order earned, never more.
 */
export function pointsToReverse(input: {
  readonly earnedPoints: number;
  readonly reversedPoints: number;
  readonly reversedCentavos: Centavos;
  readonly refundCentavos: Centavos;
  readonly paidCentavos: Centavos;
}): number {
  const { earnedPoints, reversedPoints } = input;
  const left = Math.max(0, earnedPoints - reversedPoints);
  if (input.paidCentavos <= 0) return left;
  const refunded = Math.min(input.paidCentavos, input.reversedCentavos + input.refundCentavos);
  const target = Math.round((earnedPoints * refunded) / input.paidCentavos);
  return Math.min(left, Math.max(0, target - reversedPoints));
}

/** The tier for a number of points. */
export function tierFor(
  points: number,
  tiers: { readonly silverPoints: number; readonly goldPoints: number },
): PointsTier {
  if (points >= tiers.goldPoints) return "gold";
  if (points >= tiers.silverPoints) return "silver";
  return "member";
}

/** What a customer sees once points are launched. */
export interface CustomerPoints {
  readonly points: number;
  readonly tier: PointsTier;
  /** The next tier and the points still needed; null at Gold. */
  readonly next: {
    readonly tier: Exclude<PointsTier, "member">;
    readonly pointsToGo: number;
  } | null;
  readonly centavosPerPoint: number;
}

/** What the admin sees next to the points settings. */
export interface PointsAdminSummary extends PointsTotals {
  readonly launched: boolean;
}

/** What one run of the points job did. */
export interface PointsRun {
  readonly earned: number;
  readonly reversed: number;
}

/**
 * Klik Go points (docs/BUILD_PLAN.md Phase 14.10, OPEN_QUESTIONS Q42). Each delivered order earns
 * points on its item subtotal at the rate in settings; a refund takes back a share in proportion
 * to the money refunded. Points are recorded from now on, and the job's first runs fill in every
 * order delivered before, so tiers have history; customers see nothing until an admin turns on
 * "Launch points". Stamps, vouchers and referrals are separate and unchanged.
 */
export class PointsService {
  constructor(
    private readonly deps: {
      ledger: IPointsLedger;
      reader: IPointsReader;
      settings: IPointsSettings;
      access: ConsoleAccess;
      logger: Logger;
    },
  ) {}

  /**
   * Records points for delivered orders and takes them back for refunds (background job).
   * Earnings go first so a refund of an order earned in the same run is taken back at once.
   */
  async processDue(limit = 50): Promise<PointsRun> {
    const { ledger, logger } = this.deps;
    const settings = await this.deps.settings.current();
    let earned = 0;
    for (const due of await ledger.earningsDue(limit)) {
      const points = pointsForSubtotal(due.subtotalCentavos, settings.centavosPerPoint);
      const written = await ledger.record({
        customerId: due.customerId,
        orderId: due.orderId,
        refundId: null,
        kind: "earn",
        points,
        basisCentavos: due.subtotalCentavos,
      });
      if (!written) continue;
      earned += 1;
      logger.info("points.earned", { orderId: due.orderId, points });
    }
    let reversed = 0;
    for (const due of await ledger.reversalsDue(limit)) {
      const points = pointsToReverse(due);
      const written = await ledger.record({
        customerId: due.customerId,
        orderId: due.orderId,
        refundId: due.refundId,
        kind: "reverse",
        points: -points,
        basisCentavos: due.refundCentavos,
      });
      if (!written) continue;
      reversed += 1;
      logger.info("points.reversed", { orderId: due.orderId, refundId: due.refundId, points });
    }
    return { earned, reversed };
  }

  /**
   * The signed-in customer's points and tier. Reads as missing while points are not launched,
   * so no screen or API shows them before the owner decides.
   */
  async forCustomer(user: SessionUser | null): Promise<Result<CustomerPoints, AppError>> {
    if (!user) return err(new UnauthorizedError());
    const settings = await this.deps.settings.current();
    if (!settings.launched) return err(new NotFoundError("Points", "for this account"));
    const points = await this.deps.reader.balance(user.id);
    return ok(customerView(points, settings));
  }

  /** Totals for admins, whether or not points are launched. */
  async adminSummary(user: SessionUser | null): Promise<Result<PointsAdminSummary, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const settings = await this.deps.settings.current();
    const totals = await this.deps.reader.totals(settings);
    return ok({ launched: settings.launched, ...totals });
  }
}

function customerView(points: number, settings: PointsSettings): CustomerPoints {
  const tier = tierFor(points, settings);
  const next: CustomerPoints["next"] =
    tier === "member"
      ? { tier: "silver", pointsToGo: settings.silverPoints - points }
      : tier === "silver"
        ? { tier: "gold", pointsToGo: settings.goldPoints - points }
        : null;
  return { points, tier, next, centavosPerPoint: settings.centavosPerPoint };
}
