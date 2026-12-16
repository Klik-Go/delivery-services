import type { LedgerAdjustmentInput } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { FinanceTxn } from "../finance/ports";
import { line, txn } from "../finance/postings";
import type { ConsoleAccess } from "../ops/console-access";
import type { Logger } from "../ports/logger";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import type { Centavos } from "../shared/money";
import { err, ok, type Result } from "../shared/result";

export type AdjustmentParty = "merchant" | "rider";

/** A store or rider the adjustment form can pick. */
export interface AdjustmentPartyOption {
  readonly id: string;
  readonly name: string;
  readonly detail: string | null;
}

/** A saved adjustment as the service needs it (to reverse it). */
export interface StoredAdjustment {
  readonly id: string;
  readonly reference: string;
  readonly partyType: AdjustmentParty;
  readonly partyId: string;
  readonly orderId: string | null;
  readonly amountCentavos: Centavos;
  readonly reversesId: string | null;
  readonly reversedById: string | null;
}

export interface NewAdjustment {
  readonly partyType: AdjustmentParty;
  readonly partyId: string;
  readonly orderId: string | null;
  readonly amountCentavos: Centavos;
  readonly reason: string;
  readonly reversesId: string | null;
  readonly createdBy: string;
  readonly ledger: FinanceTxn;
}

export interface ILedgerAdjustmentRepository {
  party(type: AdjustmentParty, id: string): Promise<AdjustmentPartyOption | null>;
  parties(type: AdjustmentParty, term: string): Promise<AdjustmentPartyOption[]>;
  orderIdByCode(code: string): Promise<string | null>;
  adjustment(id: string): Promise<StoredAdjustment | null>;
  /**
   * Saves the adjustment and its ledger rows in one transaction. Null when `reversesId` was
   * already reversed (a unique index makes the second reversal lose).
   */
  record(input: NewAdjustment): Promise<{ readonly id: string; readonly reference: string } | null>;
}

const PAYABLE = { merchant: "merchant_payable", rider: "rider_payable" } as const;

/**
 * The posting for an adjustment: a credit raises what KlikGo owes the store or rider (paid at the
 * next weekly settlement), a charge lowers it. The other side is the manual_adjustments expense
 * account, so the bookkeeper sees every hand-made change in one place (docs/BUSINESS.md §6.5).
 */
export function adjustmentTxn(
  partyType: AdjustmentParty,
  partyId: string,
  amountCentavos: Centavos,
  memo: string,
): FinanceTxn {
  return txn([
    line("manual_adjustments", "platform", null, amountCentavos, memo),
    line(PAYABLE[partyType], partyType, partyId, -amountCentavos, memo),
  ]);
}

export interface AdjustmentResult {
  readonly id: string;
  readonly reference: string;
  readonly amountCentavos: Centavos;
}

/**
 * Manual money changes for stores and riders (admins only). Ledger rows are append-only, so an
 * adjustment is never edited or deleted: a mistake is undone by reversing it, once, which books
 * the opposite amount and links the two.
 */
export class LedgerAdjustmentService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly adjustments: ILedgerAdjustmentRepository;
      readonly logger: Logger;
    },
  ) {}

  async parties(
    user: SessionUser | null,
    type: AdjustmentParty,
    term: string,
  ): Promise<Result<AdjustmentPartyOption[], AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    return ok(await this.deps.adjustments.parties(type, term));
  }

  async create(
    user: SessionUser | null,
    input: LedgerAdjustmentInput,
  ): Promise<Result<AdjustmentResult, AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    const party = await this.deps.adjustments.party(input.partyType, input.partyId);
    if (!party) {
      return err(
        new NotFoundError(input.partyType === "merchant" ? "Store" : "Rider", input.partyId),
      );
    }
    let orderId: string | null = null;
    if (input.orderCode) {
      orderId = await this.deps.adjustments.orderIdByCode(input.orderCode);
      if (!orderId) {
        return err(
          new ValidationError("No order has that code.", [
            { path: "orderCode", message: "No order has that code." },
          ]),
        );
      }
    }
    const amount = input.direction === "credit" ? input.amountCentavos : -input.amountCentavos;
    return this.book(allowed.value, {
      partyType: input.partyType,
      partyId: party.id,
      orderId,
      amountCentavos: amount,
      reason: input.reason,
      reversesId: null,
    });
  }

  async reverse(
    user: SessionUser | null,
    adjustmentId: string,
    reason: string,
  ): Promise<Result<AdjustmentResult, AppError>> {
    const allowed = this.deps.access.platform(user);
    if (!allowed.ok) return allowed;
    const original = await this.deps.adjustments.adjustment(adjustmentId);
    if (!original) return err(new NotFoundError("Adjustment", adjustmentId));
    if (original.reversesId) {
      return err(new ConflictError("This is already a reversal. Record a new adjustment instead."));
    }
    if (original.reversedById) return err(new ConflictError("This adjustment was reversed."));
    return this.book(allowed.value, {
      partyType: original.partyType,
      partyId: original.partyId,
      orderId: original.orderId,
      amountCentavos: -original.amountCentavos,
      reason: `Reverses ${original.reference}: ${reason}`,
      reversesId: original.id,
    });
  }

  private async book(
    user: SessionUser,
    draft: Omit<NewAdjustment, "createdBy" | "ledger">,
  ): Promise<Result<AdjustmentResult, AppError>> {
    const memo = `Manual adjustment: ${draft.reason}`.slice(0, 300);
    const saved = await this.deps.adjustments.record({
      ...draft,
      createdBy: user.id,
      ledger: adjustmentTxn(draft.partyType, draft.partyId, draft.amountCentavos, memo),
    });
    if (!saved) return err(new ConflictError("This adjustment was reversed."));
    await this.deps.access.record(
      user,
      draft.reversesId ? "ledger.adjustment_reverse" : "ledger.adjustment",
      { type: "ledger_adjustments", id: saved.id },
      {
        reason: draft.reason,
        partyType: draft.partyType,
        partyId: draft.partyId,
        amountCentavos: draft.amountCentavos,
        reversesId: draft.reversesId,
      },
    );
    this.deps.logger.info("ledger.adjustment", {
      adjustmentId: saved.id,
      amountCentavos: draft.amountCentavos,
    });
    return ok({ ...saved, amountCentavos: draft.amountCentavos });
  }
}
