import { describe, expect, it } from "vitest";
import { localeCookie } from "./locale-cookie";

describe("localeCookie", () => {
  it("remembers Filipino for a year on this device", () => {
    expect(localeCookie("fil", false)).toBe(
      "NEXT_LOCALE=fil; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });

  it("marks the cookie Secure on https", () => {
    expect(localeCookie("en", true)).toContain("; Secure");
  });
});
