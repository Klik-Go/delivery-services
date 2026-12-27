import { describe, expect, it } from "vitest";
import { chooseStore, requestedStore } from "./merchant-store-cookie";

const A = "5eed0000-0000-4000-8000-000000000101";
const B = "5eed0000-0000-4000-8000-000000000102";

describe("requestedStore", () => {
  it("reads the store a merchant page asks for", () => {
    expect(requestedStore("/merchant/orders", new URLSearchParams({ store: A }))).toBe(A);
    expect(requestedStore("/merchant", new URLSearchParams({ store: A.toUpperCase() }))).toBe(A);
  });

  it("ignores other pages, a missing store and anything that is not a store id", () => {
    expect(requestedStore("/admin", new URLSearchParams({ store: A }))).toBeNull();
    expect(requestedStore("/merchants-like", new URLSearchParams({ store: A }))).toBeNull();
    expect(requestedStore("/merchant", new URLSearchParams())).toBeNull();
    expect(requestedStore("/merchant", new URLSearchParams({ store: "x; Path=/" }))).toBeNull();
  });
});

describe("chooseStore", () => {
  it("opens the store asked for when the person works there", () => {
    expect(chooseStore([A, B], B, A)).toBe(B);
  });

  it("opens the remembered store when the link names none", () => {
    expect(chooseStore([A, B], undefined, B)).toBe(B);
  });

  it("falls back to the first store when the asked-for or remembered one is not theirs", () => {
    expect(chooseStore([A, B], "someone-else", "also-not-theirs")).toBe(A);
  });

  it("has nothing to open for someone with no store", () => {
    expect(chooseStore([], A, A)).toBeNull();
  });
});
