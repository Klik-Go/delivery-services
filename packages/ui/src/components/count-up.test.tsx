// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CountUp } from "./count-up";

function motion(reduced: boolean): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce") }));
}

// Unmount first: a running count-up must not schedule frames after jsdom is torn down.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CountUp", () => {
  it("always gives assistive tech the exact value", () => {
    motion(false);
    render(<CountUp value={12345} format={(n) => `₱${String(n)}`} />);
    expect(screen.getByText("₱12345", { selector: ".sr-only" })).toBeTruthy();
  });

  it("shows the final value at once under reduced motion", async () => {
    motion(true);
    render(<CountUp value={42} format={String} />);
    await act(async () => Promise.resolve());
    expect(screen.getAllByText("42")).toHaveLength(2);
  });

  it("stops animating when it leaves the page", () => {
    motion(false);
    const cancel = vi.spyOn(window, "cancelAnimationFrame");
    const { unmount } = render(<CountUp value={500} />);
    unmount();
    expect(cancel).toHaveBeenCalled();
    cancel.mockRestore();
  });

  it("groups thousands when no format is given", async () => {
    motion(true);
    render(<CountUp value={9412} />);
    await act(async () => Promise.resolve());
    expect(screen.getByText("9,412", { selector: ".sr-only" })).toBeTruthy();
  });
});
