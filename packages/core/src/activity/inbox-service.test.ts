import { describe, expect, it } from "vitest";
import { FakeClock } from "../testing/fake-clock";
import { InMemoryInbox } from "../testing/activity-fakes";
import { sessionUser } from "../testing/session-users";
import { INBOX_PAGE, InboxService, inboxKindOf } from "./inbox-service";
import type { InboxRecord } from "./ports";

const ana = sessionUser("ana", [{ role: "customer" }]);
const ben = sessionUser("ben", [{ role: "customer" }]);

function message(id: string, minute: number, extra: Partial<InboxRecord> = {}): InboxRecord {
  return {
    id,
    template: "order_picked_up",
    params: { code: "KG-1001", store: "Kape't Tinapay", orderId: "o1" },
    orderId: "o1",
    createdAt: new Date(Date.UTC(2026, 11, 16, 10, minute)),
    readAt: null,
    ...extra,
  };
}

function setup(): { inbox: InMemoryInbox; service: InboxService; clock: FakeClock } {
  const inbox = new InMemoryInbox();
  const clock = new FakeClock(new Date("2026-12-16T12:00:00Z"));
  return { inbox, clock, service: new InboxService({ inbox, clock }) };
}

describe("InboxService", () => {
  it("asks a guest to sign in before showing any messages", async () => {
    const { service } = setup();
    const page = await service.page(null, null);
    expect(page.ok).toBe(false);
    expect((await service.unread(null)).ok).toBe(false);
    expect((await service.markRead(null, "all")).ok).toBe(false);
  });

  it("shows the person's own messages newest first, in words, with where each one opens", async () => {
    const { inbox, service } = setup();
    inbox.add("ana", message("m1", 1));
    inbox.add("ana", message("m2", 5, { template: "order_delivered", readAt: new Date() }));
    inbox.add("ben", message("m3", 9));

    const page = await service.page(ana, null);

    expect(page.ok && page.value.entries.map((e) => e.id)).toEqual(["m2", "m1"]);
    expect(page.ok && page.value.entries[1]).toMatchObject({
      title: "Your order is on the way",
      url: "/orders/o1",
      kind: "order",
      read: false,
    });
    expect(page.ok && page.value.unread).toBe(1);
    expect(page.ok && page.value.nextBefore).toBeNull();
  });

  it("pages long inboxes and says where the next page starts", async () => {
    const { inbox, service } = setup();
    for (let i = 0; i < INBOX_PAGE + 2; i += 1) inbox.add("ana", message(`m${String(i)}`, i));

    const first = await service.page(ana, null);
    expect(first.ok && first.value.entries).toHaveLength(INBOX_PAGE);
    const before = first.ok ? first.value.nextBefore : null;
    expect(before).not.toBeNull();

    const second = await service.page(ana, before);
    expect(second.ok && second.value.entries.map((e) => e.id)).toEqual(["m1", "m0"]);
    expect(second.ok && second.value.nextBefore).toBeNull();
  });

  it("marks everything read, or only the messages named, and never someone else's", async () => {
    const { inbox, service } = setup();
    inbox.add("ana", message("m1", 1));
    inbox.add("ana", message("m2", 2));
    inbox.add("ben", message("m3", 3));

    const one = await service.markRead(ana, ["m1", "m3"]);
    expect(one.ok && one.value).toEqual({ changed: 1, unread: 1 });

    const all = await service.markRead(ana, "all");
    expect(all.ok && all.value).toEqual({ changed: 1, unread: 0 });
    expect(await inbox.unreadCount("ben")).toBe(1);

    const none = await service.markRead(ben, []);
    expect(none.ok && none.value).toEqual({ changed: 0, unread: 1 });
    const unread = await service.unread(ben);
    expect(unread.ok && unread.value).toBe(1);
  });

  it("files order updates under orders and everything else under the account", () => {
    expect(inboxKindOf("order_delivered")).toBe("order");
    expect(inboxKindOf("rider_approved")).toBe("account");
  });
});
