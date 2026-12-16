import { ConsoleTagsQuerySchema, ProductTagCreateSchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { FakeClock, FakeConsoleTags, MemoryAuditLog, OpsState, sessionUser } from "../testing";
import { ConsoleTagsService, type ConsoleTagRow } from "./tags";

const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);

let sequence = 0;
function tag(over: Partial<ConsoleTagRow>): ConsoleTagRow {
  sequence += 1;
  return {
    id: `tag-x${String(sequence)}`,
    name: "Filipino",
    slug: `filipino-${String(sequence)}`,
    type: "cuisine",
    color: "amber",
    isVisible: true,
    description: null,
    archivedAt: null,
    products: 12,
    merchants: 4,
    updatedAt: NOW,
    ...over,
  };
}

function world() {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleTags(() => clock.now());
  const service = new ConsoleTagsService({ access, query, clock });
  return { state, query, service };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleTagsQuerySchema.parse(input);
const newTag = (input: Record<string, unknown>) =>
  ProductTagCreateSchema.parse({ type: "badge", color: "purple", ...input });

describe("ConsoleTagsService.list", () => {
  it("counts tags by type, keeps archived ones in their own tab and filters by visibility", async () => {
    const { query, service } = world();
    query.tags.push(
      tag({}),
      tag({ type: "dietary", name: "Vegetarian" }),
      tag({ type: "badge", name: "Holiday bundle", isVisible: false }),
      tag({ type: "badge", name: "Old badge", archivedAt: NOW }),
    );

    const all = await service.list(admin, parse());
    const hidden = await service.list(admin, parse({ visibility: "hidden" }));
    const archived = await service.list(admin, parse({ tab: "archived" }));

    expect(all.ok && all.value.counts).toEqual({
      all: 3,
      cuisine: 1,
      dietary: 1,
      category: 0,
      badge: 1,
      archived: 1,
    });
    expect(hidden.ok && hidden.value.rows.map((r) => r.name)).toEqual(["Holiday bundle"]);
    expect(archived.ok && archived.value.rows.map((r) => r.name)).toEqual(["Old badge"]);
  });

  it("is for admins only: coordinators and signed-out people are turned away", async () => {
    const { service } = world();
    const coord = await service.list(coordinator, parse());
    const nobody = await service.list(null, parse());
    expect(!coord.ok && coord.error.code).toBe("FORBIDDEN");
    expect(!nobody.ok && nobody.error.code).toBe("UNAUTHORIZED");
  });
});

describe("ConsoleTagsService.create and update", () => {
  it("makes the slug from the name, records who added it, and refuses a slug already in use", async () => {
    const { query, service, state } = world();

    const created = await service.create(admin, newTag({ name: "Best Seller" }));
    const again = await service.create(admin, newTag({ name: "Best seller!" }));

    expect(created.ok && query.tags[0]?.slug).toBe("best-seller");
    expect(!again.ok && again.error.code).toBe("CONFLICT");
    expect(state.audit.map((a) => a.action)).toEqual(["tag.create"]);
  });

  it("refuses a name it cannot make a slug from", async () => {
    const { service } = world();
    const result = await service.create(admin, newTag({ name: "!!" }));
    expect(!result.ok && result.error.code).toBe("VALIDATION_FAILED");
  });

  it("edits name, visibility and description, and clears an empty description", async () => {
    const { query, service, state } = world();
    query.tags.push(tag({ id: "tag-1", description: "Old text" }));

    const result = await service.update(admin, "tag-1", {
      name: "Pinoy favourites",
      isVisible: false,
      description: "",
    });

    expect(result.ok).toBe(true);
    expect(query.tags[0]).toMatchObject({
      name: "Pinoy favourites",
      isVisible: false,
      description: null,
    });
    expect(state.audit[0]?.meta).toMatchObject({
      fields: "name,isVisible,description",
      isVisible: false,
    });
  });

  it("reports a missing tag and a slug clash", async () => {
    const { query, service } = world();
    query.tags.push(tag({ id: "tag-1", slug: "coffee" }), tag({ id: "tag-2", slug: "tea" }));
    const missing = await service.update(admin, "nope", { name: "X tag" });
    const clash = await service.update(admin, "tag-2", { slug: "coffee" });
    expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
    expect(!clash.ok && clash.error.code).toBe("CONFLICT");
  });
});

describe("ConsoleTagsService.archive and restore", () => {
  it("archives with a reason instead of deleting, and restores it later", async () => {
    const { query, service, state } = world();
    query.tags.push(tag({ id: "tag-1" }));

    const archived = await service.archive(admin, "tag-1", "Duplicate of Filipino food");
    const twice = await service.archive(admin, "tag-1", "Again");
    const restored = await service.restore(admin, "tag-1", "Merchants still use it");

    expect(archived.ok && restored.ok).toBe(true);
    expect(!twice.ok && twice.error.code).toBe("CONFLICT");
    expect(query.tags[0]?.archivedAt).toBeNull();
    expect(state.audit.map((a) => [a.action, a.meta.reason])).toEqual([
      ["tag.archive", "Duplicate of Filipino food"],
      ["tag.restore", "Merchants still use it"],
    ]);
  });

  it("cannot archive a tag that does not exist", async () => {
    const { service } = world();
    const result = await service.archive(admin, "nope", "Cleanup");
    expect(!result.ok && result.error.code).toBe("NOT_FOUND");
  });
});

describe("ConsoleTagsService.exportCsv", () => {
  it("downloads the current tab as CSV and audits the download", async () => {
    const { query, service, state } = world();
    query.tags.push(tag({ name: "Halal", slug: "halal", type: "dietary" }));

    const csv = await service.exportCsv(admin, {
      tab: "dietary",
      q: undefined,
      visibility: undefined,
    });
    const refused = await service.exportCsv(coordinator, {
      tab: "all",
      q: undefined,
      visibility: undefined,
    });

    expect(csv.ok && csv.value.body).toContain(`"Halal","halal","dietary","amber","visible",12,4`);
    expect(csv.ok && csv.value.filename).toBe("klikgo-product-tags-2026-12-16.csv");
    expect(!refused.ok && refused.error.code).toBe("FORBIDDEN");
    expect(state.audit.map((a) => a.action)).toEqual(["console.export"]);
  });
});
