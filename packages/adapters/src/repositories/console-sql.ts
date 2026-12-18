import type { ZoneScope } from "@klikgo/core";
import { Prisma } from "@klikgo/db";
import { containsPattern } from "./prisma-console-search";

/** `column` is one of the zones in scope (every zone for admins). */
export function zoneFilter(column: Prisma.Sql, scope: ZoneScope): Prisma.Sql {
  if (scope === "all") return Prisma.sql`true`;
  if (scope.length === 0) return Prisma.sql`false`;
  return Prisma.sql`${column} = any(${[...scope]}::uuid[])`;
}

/** Any of the columns contains the search term (case-insensitive); true without a term. */
export function searchFilter(term: string | undefined, columns: readonly Prisma.Sql[]): Prisma.Sql {
  if (!term) return Prisma.sql`true`;
  const pattern = containsPattern(term);
  return Prisma.sql`(${Prisma.join(
    columns.map((column) => Prisma.sql`${column} ilike ${pattern}`),
    " or ",
  )})`;
}

/** `column = value` when a filter is chosen; true otherwise. */
export function equalsFilter(column: Prisma.Sql, value: string | undefined): Prisma.Sql {
  return value === undefined ? Prisma.sql`true` : Prisma.sql`${column}::text = ${value}`;
}

export const num = (value: bigint | number | Prisma.Decimal | null | undefined): number =>
  Number(value ?? 0);

export const numOrNull = (
  value: bigint | number | Prisma.Decimal | null | undefined,
): number | null => (value === null || value === undefined ? null : Number(value));

/** A short, quotable code from a uuid: PREFIX- plus its first 8 hex digits in capitals. */
export function shortCode(prefix: string, id: string): string {
  return `${prefix}-${id.slice(0, 8).toUpperCase()}`;
}
