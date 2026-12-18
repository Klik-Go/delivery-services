import { ConsoleMerchantsQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { AuthorizationService } from "../auth/authorization-service";
import { ConsoleAccess } from "../ops/console-access";
import { RateLimitedError } from "../shared/errors";
import { err, ok } from "../shared/result";
import {
  FakeClock,
  FakeConsoleMerchants,
  InMemoryBusinessSettings,
  MemoryAuditLog,
  OpsState,
  sessionUser,
} from "../testing";
import type { ConsoleMerchantRow } from "./merchants";
import { ConsoleMerchantsService } from "./merchants";

const NOW = new Date("2026-12-16T05:30:00Z");
const admin = sessionUser("admin-1", [{ role: "admin" }]);
const coordinator = sessionUser("coord-1", [{ role: "coordinator", zoneId: "makati" }]);
const CEBU = "7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f";

let sequence = 0;
function store(over: Partial<ConsoleMerchantRow>): ConsoleMerchantRow {
  sequence += 1;
  return {
    kind: "store",
    id: `store-${String(sequence)}`,
    name: "Kusina ni Mang Ben",
    slug: "kusina-ni-mang-ben",
    category: "food",
    ownerName: "Benjamin Cruz",
    phone: "+639170000010",
    email: null,
    address: "Ayala Ave, Makati",
    zoneId: "makati",
    zoneName: "Makati CBD",
    status: "active",
    isOpen: true,
    commissionBps: 1200,
    ratingAvg: 4.8,
    ratingCount: 300,
    orders30d: 2418,
    strikes: 0,
    createdAt: NOW,
    ...over,
  };
}

function world(limited = false) {
  const clock = new FakeClock(NOW);
  const state = new OpsState(() => clock.now());
  const access = new ConsoleAccess(new AuthorizationService(), new MemoryAuditLog(state));
  const query = new FakeConsoleMerchants();
  const applications: { name: string; ip: string }[] = [];
  const settings = new InMemoryBusinessSettings();
  const service = new ConsoleMerchantsService({
    access,
    query,
    settings,
    clock,
    onboarding: {
      apply: (input, context) => {
        if (limited) return Promise.resolve(err(new RateLimitedError("Too many", 60)));
        applications.push({ name: input.businessName, ip: context.clientIp });
        return Promise.resolve(ok({ applicationId: "app-1", inArea: true, zoneName: "Makati" }));
      },
    },
  });
  return { state, query, applications, service, settings };
}

const parse = (input: Record<string, unknown> = {}) => ConsoleMerchantsQuerySchema.parse(input);

describe("ConsoleMerchantsService.list", () => {
  it("lists stores and waiting applications together, with a tab for each status", async () => {
    const { query, service } = world();
    query.merchants.push(
      store({}),
      store({ status: "suspended" }),
      store({ kind: "application", status: "pending", commissionBps: null }),
      store({ category: "pharmacy", name: "Green Leaf Pharmacy" }),
      store({ zoneId: CEBU }),
    );

    const all = await service.list(coordinator, parse());
    const pharmacies = await service.list(admin, parse({ category: "pharmacy" }));
    const pending = await service.list(admin, parse({ tab: "pending" }));

    expect(all.ok && all.value.counts).toEqual({ all: 4, active: 2, pending: 1, suspended: 1 });
    expect(pharmacies.ok && pharmacies.value.rows.map((r) => r.name)).toEqual([
      "Green Leaf Pharmacy",
    ]);
    expect(pending.ok && pending.value.rows[0]?.kind).toBe("application");
  });

  it("counts strikes over the admin's window and passes the alert rule to the screen", async () => {
    const { query, service, settings } = world();
    settings.value = {
      ...settings.value,
      stores: { ...settings.value.stores, strikeAlertCount: 4, strikeWindowDays: 14 },
    };
    query.merchants.push(store({ strikes: 5 }));

    const page = await service.list(admin, parse());

    expect(query.lastFilter?.strikesSince).toEqual(new Date("2026-12-02T05:30:00Z"));
    expect(page.ok && page.value.rows[0]?.strikes).toBe(5);
    expect(page.ok && page.value.stats).toMatchObject({
      strikeAlertCount: 4,
      strikeWindowDays: 14,
    });
  });

  it("shows nothing for a zone outside the coordinator's, and exports without paging", async () => {
    const { query, service } = world();
    for (let index = 0; index < 21; index += 1) query.merchants.push(store({}));
    const outside = await service.list(coordinator, parse({ zoneId: CEBU }));
    const exported = await service.exportRows(admin, { tab: "all" } as never);
    const exportedOutside = await service.exportRows(coordinator, {
      tab: "all",
      zoneId: CEBU,
    } as never);

    expect(outside.ok && outside.value.total).toBe(0);
    expect(exported.ok && exported.value).toHaveLength(21);
    expect(exportedOutside.ok && exportedOutside.value).toEqual([]);
    expect((await service.exportRows(null, { tab: "all" } as never)).ok).toBe(false);
    expect((await service.list(null, parse())).ok).toBe(false);
  });
});

describe("ConsoleMerchantsService.update", () => {
  it("lets admins correct the listing, normalising the phone, with an audited reason", async () => {
    const { query, state, service } = world();
    const row = store({});
    query.merchants.push(row);

    const result = await service.update(admin, row.id, {
      name: "Kusina ni Mang Ben (Ayala)",
      phone: "0917 555 0101",
      reason: "Owner asked to rename",
    });

    expect(result.ok).toBe(true);
    expect(query.patches[0]?.patch).toMatchObject({
      name: "Kusina ni Mang Ben (Ayala)",
      phone: "+639175550101",
    });
    expect(state.audit.at(-1)).toMatchObject({
      action: "merchant.update",
      meta: { reason: "Owner asked to rename", phoneChanged: true, addressChanged: false },
    });
  });

  it("is for admins, on stores that exist, with a valid phone", async () => {
    const { query, service } = world();
    const row = store({});
    query.merchants.push(row);
    const byCoordinator = await service.update(coordinator, row.id, { name: "X Y", reason: "abc" });
    const missing = await service.update(admin, "nope", { name: "X Y", reason: "abc" });
    const badPhone = await service.update(admin, row.id, { phone: "1234567", reason: "abc" });
    query.raceOnUpdate = true;
    const raced = await service.update(admin, row.id, { category: "grocery", reason: "abc" });

    expect(byCoordinator.ok ? null : byCoordinator.error.code).toBe("FORBIDDEN");
    expect(missing.ok ? null : missing.error.code).toBe("NOT_FOUND");
    expect(badPhone.ok ? null : badPhone.error.code).toBe("VALIDATION_FAILED");
    expect(raced.ok ? null : raced.error.code).toBe("CONFLICT");
  });
});

describe("ConsoleMerchantsService.create", () => {
  const input = {
    businessName: "Sizzle House Grill",
    ownerName: "Carlo Domingo",
    phone: "09175550111",
    email: "carlo@example.com",
    category: "food" as const,
    barangay: "Ermita",
    city: "Manila",
    location: { lat: 14.58, lng: 120.98 },
    website: "ignored",
  };

  it("records an application for review, never tripping the bot trap, and audits it", async () => {
    const { applications, state, service } = world();

    const receipt = await service.create(admin, input);

    expect(receipt.ok && receipt.value.applicationId).toBe("app-1");
    expect(applications).toEqual([{ name: "Sizzle House Grill", ip: "console:admin-1" }]);
    expect(state.audit.at(-1)).toMatchObject({
      action: "merchant.application_create",
      entityId: "app-1",
    });
  });

  it("is for admins and passes onboarding refusals through", async () => {
    const refused = await world().service.create(coordinator, input);
    const limited = await world(true).service.create(admin, input);
    expect(refused.ok ? null : refused.error.code).toBe("FORBIDDEN");
    expect(limited.ok ? null : limited.error.code).toBe("RATE_LIMITED");
  });
});
