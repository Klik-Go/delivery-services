import {
  type ConsoleTagsQuery,
  type ConsoleTagTab,
  type ProductTagColor,
  type ProductTagCreateInput,
  type ProductTagType,
  type ProductTagUpdateInput,
} from "@klikgo/types";
import type { SessionUser } from "../auth/session-user";
import type { CsvFile } from "../finance/payout-service";
import type { ConsoleAccess } from "../ops/console-access";
import type { Clock } from "../ports/clock";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import { manilaMonthStart, slugFor } from "./catalog";
import { tagsCsv } from "./exports";
import {
  auditedExport,
  EXPORT_LIMIT,
  pageWindow,
  type PageWindow,
  type RecordPage,
} from "./records";

export interface ConsoleTagRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly type: ProductTagType;
  readonly color: ProductTagColor;
  readonly isVisible: boolean;
  readonly description: string | null;
  readonly archivedAt: Date | null;
  /** Menu items carrying the tag. */
  readonly products: number;
  /** Stores with at least one item carrying the tag. */
  readonly merchants: number;
  readonly updatedAt: Date;
}

export interface ConsoleTagStats {
  /** Tags not archived. */
  readonly total: number;
  readonly addedThisMonth: number;
  /** Menu items with at least one live tag, and all menu items. */
  readonly taggedProducts: number;
  readonly allProducts: number;
  readonly hidden: number;
  readonly mostUsed: { readonly name: string; readonly products: number } | null;
}

export interface ConsoleTagFilter {
  readonly tab: ConsoleTagTab;
  readonly q: string | undefined;
  readonly visibility: "visible" | "hidden" | undefined;
}

export interface TagFields {
  readonly name: string;
  readonly slug: string;
  readonly type: ProductTagType;
  readonly color: ProductTagColor;
  readonly isVisible: boolean;
  readonly description: string | null;
}

export type TagPatch = { readonly [K in keyof TagFields]?: TagFields[K] | undefined };

export interface IConsoleTagsQuery {
  rows(filter: ConsoleTagFilter, window: PageWindow): Promise<ConsoleTagRow[]>;
  counts(filter: Omit<ConsoleTagFilter, "tab">): Promise<Record<ConsoleTagTab, number>>;
  stats(monthStart: Date): Promise<ConsoleTagStats>;
  tag(
    tagId: string,
  ): Promise<{ readonly id: string; readonly name: string; readonly archived: boolean } | null>;
  /** Null when the slug is taken. */
  create(fields: TagFields, createdBy: string): Promise<string | null>;
  update(tagId: string, patch: TagPatch): Promise<"ok" | "missing" | "slug_taken">;
  setArchived(tagId: string, archived: boolean): Promise<boolean>;
}

export type ConsoleTagsPage = RecordPage<ConsoleTagRow, ConsoleTagTab, ConsoleTagStats>;

const slugTaken = (): ConflictError =>
  new ConflictError("Another tag already uses this slug. Pick another.");

/**
 * The console's Product tags screen: the one list of tags that powers search, filters and badges in
 * the customer app (admins only). Tags are archived, never deleted, so archiving is undone by a
 * restore and every product keeps its tags in between; both need a reason for the activity log.
 */
export class ConsoleTagsService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly query: IConsoleTagsQuery;
      readonly clock: Clock;
    },
  ) {}

  async list(
    user: SessionUser | null,
    input: ConsoleTagsQuery,
  ): Promise<Result<ConsoleTagsPage, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const window = pageWindow(input.page);
    const filter = { tab: input.tab, q: input.q, visibility: input.visibility };
    const [rows, counts, stats] = await Promise.all([
      this.deps.query.rows(filter, window),
      this.deps.query.counts(filter),
      this.deps.query.stats(manilaMonthStart(this.deps.clock.now())),
    ]);
    return ok({
      rows,
      total: counts[input.tab],
      page: input.page,
      pageSize: window.limit,
      counts,
      stats,
    });
  }

  async create(
    user: SessionUser | null,
    input: ProductTagCreateInput,
  ): Promise<Result<{ readonly tagId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const slug = input.slug ?? slugFor(input.name, 48);
    if (!slug) {
      const message = "Give the tag a slug with letters or numbers.";
      return err(new ValidationError(message, [{ path: "slug", message }]));
    }
    const tagId = await this.deps.query.create(
      {
        name: input.name,
        slug,
        type: input.type,
        color: input.color,
        isVisible: input.isVisible,
        description: input.description ?? null,
      },
      admin.value.id,
    );
    if (!tagId) return err(slugTaken());
    await this.deps.access.record(
      admin.value,
      "tag.create",
      { type: "product_tags", id: tagId },
      { slug, type: input.type, isVisible: input.isVisible },
    );
    return ok({ tagId });
  }

  async update(
    user: SessionUser | null,
    tagId: string,
    input: ProductTagUpdateInput,
  ): Promise<Result<{ readonly tagId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const patch: TagPatch = {
      name: input.name,
      slug: input.slug,
      type: input.type,
      color: input.color,
      isVisible: input.isVisible,
      description: input.description === undefined ? undefined : input.description || null,
    };
    const saved = await this.deps.query.update(tagId, patch);
    if (saved === "missing") return err(new NotFoundError("Tag", tagId));
    if (saved === "slug_taken") return err(slugTaken());
    await this.deps.access.record(
      admin.value,
      "tag.update",
      { type: "product_tags", id: tagId },
      {
        fields: Object.entries(patch)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key)
          .join(","),
        ...(input.isVisible === undefined ? {} : { isVisible: input.isVisible }),
      },
    );
    return ok({ tagId });
  }

  /** Hides the tag from every product, customer and store until it is restored. */
  archive(
    user: SessionUser | null,
    tagId: string,
    reason: string,
  ): Promise<Result<{ readonly tagId: string }, AppError>> {
    return this.setArchived(user, tagId, reason, true);
  }

  restore(
    user: SessionUser | null,
    tagId: string,
    reason: string,
  ): Promise<Result<{ readonly tagId: string }, AppError>> {
    return this.setArchived(user, tagId, reason, false);
  }

  async exportCsv(
    user: SessionUser | null,
    input: Omit<ConsoleTagsQuery, "page">,
  ): Promise<Result<CsvFile, AppError>> {
    const admin = this.deps.access.platform(user);
    const rows: Result<ConsoleTagRow[], AppError> = admin.ok
      ? ok(
          await this.deps.query.rows(
            { tab: input.tab, q: input.q, visibility: input.visibility },
            { offset: 0, limit: EXPORT_LIMIT },
          ),
        )
      : admin;
    return auditedExport(this.deps.access, user, "product_tags", input.tab, rows, (all) =>
      tagsCsv(all, this.deps.clock.now()),
    );
  }

  private async setArchived(
    user: SessionUser | null,
    tagId: string,
    reason: string,
    archived: boolean,
  ): Promise<Result<{ readonly tagId: string }, AppError>> {
    const admin = this.deps.access.platform(user);
    if (!admin.ok) return admin;
    const tag = await this.deps.query.tag(tagId);
    if (!tag) return err(new NotFoundError("Tag", tagId));
    if (tag.archived === archived) {
      return err(
        new ConflictError(archived ? "This tag is already archived." : "This tag is not archived."),
      );
    }
    await this.deps.query.setArchived(tagId, archived);
    await this.deps.access.record(
      admin.value,
      archived ? "tag.archive" : "tag.restore",
      { type: "product_tags", id: tagId },
      { reason },
    );
    return ok({ tagId });
  }
}
