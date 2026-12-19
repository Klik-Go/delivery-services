import { describe, expect, it } from "vitest";
import { DEMO_RIDERS } from "./demo-riders";

describe("demo riders", () => {
  it("puts at least 2 riders online in every launch zone, so the demo stores get deliveries", () => {
    const zones = new Set(DEMO_RIDERS.map((rider) => rider.zoneSlug));
    for (const zone of zones) {
      const online = DEMO_RIDERS.filter((r) => r.zoneSlug === zone && r.state === "online");
      expect(online.length, zone).toBeGreaterThanOrEqual(2);
      for (const rider of online) expect(rider.at, rider.fullName).toBeDefined();
    }
  });
});
