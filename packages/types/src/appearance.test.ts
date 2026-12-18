import { describe, expect, it } from "vitest";
import { THEME_PREFERENCES, themeFromCookie } from "./appearance";

describe("theme preference", () => {
  it("lists light first, then dark", () => {
    expect(THEME_PREFERENCES).toEqual(["light", "dark"]);
  });

  it("reads a valid cookie value", () => {
    expect(themeFromCookie("dark")).toBe("dark");
    expect(themeFromCookie("light")).toBe("light");
  });

  it("falls back to light for a missing or tampered value", () => {
    for (const raw of [undefined, null, "", "DARK", "system", "dark; path=/", "<script>"]) {
      expect(themeFromCookie(raw)).toBe("light");
    }
  });
});
