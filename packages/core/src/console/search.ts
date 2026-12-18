import type { ConsoleSearchKind } from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import { actingRole, type ConsoleAccess } from "../ops/console-access";
import type { ZoneScope } from "../ops/ports";
import type { AppError } from "../shared/errors";
import { ok, type Result } from "../shared/result";

/** One raw match from the search read model. */
export interface SearchMatch {
  readonly kind: ConsoleSearchKind;
  readonly id: string;
  /** Order code, store name, person's name or promo code. */
  readonly title: string;
  /** Short context: the area, the person's role, the promo's state. Never contact details. */
  readonly detail: string;
}

/** Read model behind the console's global search. */
export interface IConsoleSearchQuery {
  /**
   * Up to `limit` matches per kind for `term` (already trimmed): orders by code, merchants by
   * name, riders (and, with `people: "staff"`, console staff) by name, and promos by code when
   * `promos` is true. Everything is narrowed to `scope`.
   */
  search(input: {
    readonly term: string;
    readonly scope: ZoneScope;
    readonly staff: boolean;
    readonly promos: boolean;
    readonly limit: number;
  }): Promise<SearchMatch[]>;
}

/** A search result with where it opens in the console. */
export interface SearchHit extends SearchMatch {
  readonly href: string;
}

export const SEARCH_LIMIT_PER_KIND = 5;

function hrefOf(match: SearchMatch): string {
  switch (match.kind) {
    case "order":
      return `/admin/orders/${match.id}`;
    case "merchant":
      return "/admin/stores";
    case "person":
      return match.detail === "rider" ? "/admin/riders" : "/admin/staff";
    case "promo":
      return "/admin/promos";
  }
}

/**
 * The top bar's "Search orders, people, merchants, codes". Coordinators find what is in their
 * zones; staff accounts and promo codes are platform-wide, so only admins find those.
 */
export class ConsoleSearchService {
  constructor(
    private readonly deps: { readonly access: ConsoleAccess; readonly query: IConsoleSearchQuery },
  ) {}

  async search(user: SessionUser | null, term: string): Promise<Result<SearchHit[], AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const admin = actingRole(allowed.value.user) === "admin";
    const matches = await this.deps.query.search({
      term: term.trim(),
      scope: allowed.value.scope,
      staff: admin,
      promos: admin,
      limit: SEARCH_LIMIT_PER_KIND,
    });
    return ok(matches.map((match) => ({ ...match, href: hrefOf(match) })));
  }
}
