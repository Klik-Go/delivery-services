import type {
  ConsoleTagFilter,
  ConsoleTagRow,
  ConsoleTagStats,
  IConsoleTagsQuery,
  PageWindow,
  TagFields,
  TagPatch,
} from "@klikgo/core";
import { Prisma, type PrismaClient } from "@klikgo/db";
import type { ConsoleTagTab, ProductTagColor, ProductTagType } from "@klikgo/types";
import { num, searchFilter } from "./console-sql";

function tabFilter(tab: ConsoleTagTab): Prisma.Sql {
  if (tab === "all") return Prisma.sql`t.archived_at is null`;
  if (tab === "archived") return Prisma.sql`t.archived_at is not null`;
  return Prisma.sql`t.archived_at is null and t.type::text = ${tab}`;
}

interface TagRow {
  id: string;
  name: string;
  slug: string;
  type: ProductTagType;
  color: ProductTagColor;
  is_visible: boolean;
  description: string | null;
  archived_at: Date | null;
  updated_at: Date;
  products: bigint;
  merchants: bigint;
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Product tags for the console. Usage counts read the links of live menu items (a deleted item
 * takes its links with it). Unique slugs come from the database, so two admins racing on the same
 * slug get a clean "taken" rather than a duplicate.
 */
export class PrismaConsoleTags implements IConsoleTagsQuery {
  constructor(private readonly prisma: PrismaClient) {}

  private where(filter: Omit<ConsoleTagFilter, "tab">): Prisma.Sql {
    const visibility =
      filter.visibility === undefined
        ? Prisma.sql`true`
        : Prisma.sql`t.is_visible = ${filter.visibility === "visible"}`;
    return Prisma.sql`${searchFilter(filter.q, [Prisma.sql`t.name`, Prisma.sql`t.slug`])} and ${visibility}`;
  }

  async rows(filter: ConsoleTagFilter, window: PageWindow): Promise<ConsoleTagRow[]> {
    const rows = await this.prisma.$queryRaw<TagRow[]>`
      select t.id, t.name, t.slug, t.type::text as type, t.color::text as color, t.is_visible,
             t.description, t.archived_at, t.updated_at,
             count(l.menu_item_id) as products,
             count(distinct i.merchant_id) as merchants
        from public.product_tags t
        left join public.menu_item_tags l on l.tag_id = t.id
        left join public.menu_items i on i.id = l.menu_item_id
       where ${this.where(filter)} and ${tabFilter(filter.tab)}
       group by t.id
       order by count(l.menu_item_id) desc, t.name, t.id
       limit ${window.limit} offset ${window.offset}`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      type: row.type,
      color: row.color,
      isVisible: row.is_visible,
      description: row.description,
      archivedAt: row.archived_at,
      products: num(row.products),
      merchants: num(row.merchants),
      updatedAt: row.updated_at,
    }));
  }

  async counts(filter: Omit<ConsoleTagFilter, "tab">): Promise<Record<ConsoleTagTab, number>> {
    const [row] = await this.prisma.$queryRaw<Record<ConsoleTagTab, bigint>[]>`
      select count(*) filter (where ${tabFilter("all")}) as all,
             count(*) filter (where ${tabFilter("cuisine")}) as cuisine,
             count(*) filter (where ${tabFilter("dietary")}) as dietary,
             count(*) filter (where ${tabFilter("category")}) as category,
             count(*) filter (where ${tabFilter("badge")}) as badge,
             count(*) filter (where ${tabFilter("archived")}) as archived
        from public.product_tags t
       where ${this.where(filter)}`;
    return {
      all: num(row?.all),
      cuisine: num(row?.cuisine),
      dietary: num(row?.dietary),
      category: num(row?.category),
      badge: num(row?.badge),
      archived: num(row?.archived),
    };
  }

  async stats(monthStart: Date): Promise<ConsoleTagStats> {
    const [row] = await this.prisma.$queryRaw<
      {
        total: bigint;
        added: bigint;
        hidden: bigint;
        tagged: bigint;
        all_products: bigint;
        top_name: string | null;
        top_products: bigint | null;
      }[]
    >`
      with live as (select * from public.product_tags where archived_at is null),
           top as (
             select t.name, count(*) as products
               from live t join public.menu_item_tags l on l.tag_id = t.id
              group by t.id, t.name
              order by count(*) desc, t.name
              limit 1)
      select (select count(*) from live) as total,
             (select count(*) from live where created_at >= ${monthStart}) as added,
             (select count(*) from live where not is_visible) as hidden,
             (select count(distinct l.menu_item_id)
                from public.menu_item_tags l join live t on t.id = l.tag_id) as tagged,
             (select count(*) from public.menu_items) as all_products,
             (select name from top) as top_name,
             (select products from top) as top_products`;
    return {
      total: num(row?.total),
      addedThisMonth: num(row?.added),
      taggedProducts: num(row?.tagged),
      allProducts: num(row?.all_products),
      hidden: num(row?.hidden),
      mostUsed:
        row?.top_name === null || row?.top_name === undefined
          ? null
          : { name: row.top_name, products: num(row.top_products) },
    };
  }

  async tag(tagId: string): Promise<{ id: string; name: string; archived: boolean } | null> {
    const row = await this.prisma.product_tags.findUnique({
      where: { id: tagId },
      select: { id: true, name: true, archived_at: true },
    });
    return row ? { id: row.id, name: row.name, archived: row.archived_at !== null } : null;
  }

  async create(fields: TagFields, createdBy: string): Promise<string | null> {
    try {
      const row = await this.prisma.product_tags.create({
        data: {
          name: fields.name,
          slug: fields.slug,
          type: fields.type,
          color: fields.color,
          is_visible: fields.isVisible,
          description: fields.description,
          created_by: createdBy,
        },
        select: { id: true },
      });
      return row.id;
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  async update(tagId: string, patch: TagPatch): Promise<"ok" | "missing" | "slug_taken"> {
    try {
      const updated = await this.prisma.product_tags.updateMany({
        where: { id: tagId },
        data: {
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.slug === undefined ? {} : { slug: patch.slug }),
          ...(patch.type === undefined ? {} : { type: patch.type }),
          ...(patch.color === undefined ? {} : { color: patch.color }),
          ...(patch.isVisible === undefined ? {} : { is_visible: patch.isVisible }),
          ...(patch.description === undefined ? {} : { description: patch.description }),
        },
      });
      return updated.count > 0 ? "ok" : "missing";
    } catch (error) {
      if (isUniqueViolation(error)) return "slug_taken";
      throw error;
    }
  }

  async setArchived(tagId: string, archived: boolean): Promise<boolean> {
    const updated = await this.prisma.$executeRaw`
      update public.product_tags
         set archived_at = case when ${archived} then now() else null end
       where id = ${tagId}::uuid`;
    return updated > 0;
  }
}
