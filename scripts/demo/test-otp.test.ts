import { describe, expect, it } from "vitest";
import { parseTestOtp, withDemoNumbers, withoutDemoNumbers } from "./test-otp";

const DEMO = ["+639170000901", "+639170000902"];

describe("demo riders' Supabase test numbers", () => {
  it("adds every demo number with the chosen code", () => {
    expect(withDemoNumbers(null, DEMO, "424242")).toBe("639170000901=424242,639170000902=424242");
  });

  it("keeps numbers that someone else added, and replaces an old demo code", () => {
    const current = "639171112222=555555, 639170000901=123456";
    expect(withDemoNumbers(current, DEMO, "424242")).toBe(
      "639170000901=424242,639170000902=424242,639171112222=555555",
    );
  });

  it("removes only the demo numbers when the riders are hidden", () => {
    const current = "639170000901=424242,639170000902=424242,639171112222=555555";
    expect(withoutDemoNumbers(current, DEMO)).toBe("639171112222=555555");
    expect(withoutDemoNumbers("639170000901=424242", DEMO)).toBe("");
  });

  it("refuses a code that is not 6 digits", () => {
    expect(() => withDemoNumbers(null, DEMO, "222")).toThrow(/6 digits/);
    expect(() => withDemoNumbers(null, DEMO, "abcdef")).toThrow(/6 digits/);
  });

  it("ignores blank and malformed entries in the current list", () => {
    expect([...parseTestOtp(" ,639170000903=,=111111,639170000904=444444").entries()]).toEqual([
      ["639170000904", "444444"],
    ]);
  });
});
