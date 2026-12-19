/** A number on the beta list, as the console shows it. */
export interface BetaTesterRecord {
  readonly id: string;
  /** E.164 (+63…). */
  readonly phone: string;
  readonly note: string | null;
  readonly addedAt: Date;
  /** The admin who added it, when their profile still has a name. */
  readonly addedByName: string | null;
  /** True once a customer account exists for this number (it has signed in before). */
  readonly hasAccount: boolean;
  /** That customer's name, when they gave one. */
  readonly customerName: string | null;
}

/** A customer who has an account with a phone number but is not on the beta list. */
export interface UnlistedCustomer {
  readonly userId: string;
  readonly phone: string;
  readonly name: string | null;
  readonly joinedAt: Date;
}

export interface NewBetaTester {
  readonly phone: string;
  readonly note: string | null;
  readonly addedBy: string;
}

/** The beta list (beta_testers): removed rows stay as history and never count as listed. */
export interface IBetaTesterRepository {
  /** Numbers on the list now, newest first. */
  listed(): Promise<BetaTesterRecord[]>;
  /** Customer accounts with a number that is not on the list, newest first. */
  unlistedCustomers(limit: number): Promise<UnlistedCustomer[]>;
  /** True when this number (E.164) is on the list now. */
  isListed(phone: string): Promise<boolean>;
  /** Adds the number; null when it is already on the list. */
  add(input: NewBetaTester): Promise<BetaTesterRecord | null>;
  /** Takes a listed number off the list; null when no listed number has this id. */
  remove(id: string, removedBy: string, at: Date): Promise<{ readonly phone: string } | null>;
}

/** The "beta list only" switch, read at sign-in (cached briefly by the adapter). */
export interface IBetaListSwitch {
  isOn(): Promise<boolean>;
}

/** What the test-code sign-in asks: may this number use the test code? */
export interface IBetaListGate {
  allows(phone: string): Promise<boolean>;
}
