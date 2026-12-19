import { describe, expect, it } from "vitest";
import { BETA_TESTER_NOTE_MAX, BetaListSwitchSchema, BetaTesterAddSchema } from "./beta-testers";

describe("beta tester schemas", () => {
  it("trims the number and the label, and the label is optional", () => {
    expect(BetaTesterAddSchema.parse({ phone: " 0917 123 4567 ", note: "  Ate Lyn " })).toEqual({
      phone: "0917 123 4567",
      note: "Ate Lyn",
    });
    expect(BetaTesterAddSchema.parse({ phone: "09171234567" })).toEqual({ phone: "09171234567" });
  });

  it("refuses an empty number, a long label and unknown fields", () => {
    expect(BetaTesterAddSchema.safeParse({ phone: "  " }).success).toBe(false);
    expect(
      BetaTesterAddSchema.safeParse({
        phone: "09171234567",
        note: "a".repeat(BETA_TESTER_NOTE_MAX + 1),
      }).success,
    ).toBe(false);
    expect(BetaTesterAddSchema.safeParse({ phone: "09171234567", role: "admin" }).success).toBe(
      false,
    );
  });

  it("takes the switch as a plain on or off", () => {
    expect(BetaListSwitchSchema.parse({ enabled: true })).toEqual({ enabled: true });
    expect(BetaListSwitchSchema.safeParse({ enabled: "yes" }).success).toBe(false);
  });
});
