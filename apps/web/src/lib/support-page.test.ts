import { describe, expect, it } from "vitest";
import { supportPageOrigin, supportPageUrl } from "./support-page";

describe("support page URL", () => {
  it("is unset until the env var is set", () => {
    expect(supportPageUrl(undefined)).toBeNull();
    expect(supportPageUrl("")).toBeNull();
    expect(supportPageOrigin(undefined)).toBeUndefined();
  });

  it("accepts an https page and exposes its origin for the CSP", () => {
    expect(supportPageUrl("https://help.example.com/klikgo")).toBe(
      "https://help.example.com/klikgo",
    );
    expect(supportPageOrigin("https://help.example.com/klikgo")).toBe("https://help.example.com");
  });

  it("refuses anything that is not https", () => {
    expect(supportPageUrl("http://help.example.com")).toBeNull();
    expect(supportPageUrl("javascript:alert(1)")).toBeNull();
    expect(supportPageUrl("not a url")).toBeNull();
    expect(supportPageOrigin("http://help.example.com")).toBeUndefined();
  });
});
