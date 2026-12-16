// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MagicRings } from "./magic-rings";
import {
  isSoftwareRenderer,
  mountMagicRings,
  parseRingColor,
  ringSettings,
} from "./magic-rings-engine";

// Unmount after each test so the idle-start timer never fires after jsdom is torn down.
afterEach(cleanup);

describe("MagicRings", () => {
  it("renders a decorative, pointer-transparent layer with no style attributes", () => {
    const { container } = render(<MagicRings className="opacity-80" />);
    const layer = container.querySelector("[data-magic-rings]");
    expect(layer?.getAttribute("aria-hidden")).toBe("true");
    expect(layer?.className).toContain("pointer-events-none");
    expect(layer?.className).toContain("opacity-80");
    expect(container.innerHTML).not.toContain("style=");
    expect(layer?.querySelector("canvas")).not.toBeNull();
  });

  it("does nothing (and throws nothing) where WebGL2 is unavailable", () => {
    const box = document.createElement("div");
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(null);
    const stop = mountMagicRings(box, canvas, { theme: "light" });
    expect(() => stop()).not.toThrow();
  });

  it("asks for no context on a software renderer, so phones without a GPU stay responsive", () => {
    const box = document.createElement("div");
    const canvas = document.createElement("canvas");
    const getContext = vi.spyOn(canvas, "getContext").mockReturnValue(null);
    mountMagicRings(box, canvas, { theme: "dark" });
    expect(getContext).toHaveBeenCalledWith(
      "webgl2",
      expect.objectContaining({ failIfMajorPerformanceCaveat: true }),
    );
  });

  it("recognises CPU-bound WebGL renderers and trusts real GPUs", () => {
    const fake = (renderer: string | null): WebGL2RenderingContext =>
      ({
        getExtension: () => (renderer === null ? null : { UNMASKED_RENDERER_WEBGL: 1 }),
        getParameter: () => renderer,
      }) as unknown as WebGL2RenderingContext;
    expect(
      isSoftwareRenderer(
        fake("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)"),
      ),
    ).toBe(true);
    expect(isSoftwareRenderer(fake("llvmpipe (LLVM 15.0.7, 256 bits)"))).toBe(true);
    expect(isSoftwareRenderer(fake("Microsoft Basic Render Driver"))).toBe(true);
    expect(isSoftwareRenderer(fake("ANGLE (Qualcomm, Adreno (TM) 610, OpenGL ES 3.2)"))).toBe(
      false,
    );
    expect(isSoftwareRenderer(fake("Apple GPU"))).toBe(false);
    expect(isSoftwareRenderer(fake(null))).toBe(false);
  });

  it("marks the layer off where it cannot draw", () => {
    const box = document.createElement("div");
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(null);
    const stop = mountMagicRings(box, canvas, { theme: "light" });
    expect(box.dataset.rings).toBe("off");
    stop();
    expect(box.dataset.rings).toBeUndefined();
  });

  it("stays off when the browser asks to save data", () => {
    const box = document.createElement("div");
    const canvas = document.createElement("canvas");
    const getContext = vi.spyOn(canvas, "getContext");
    vi.stubGlobal("navigator", { ...navigator, connection: { saveData: true } });
    try {
      mountMagicRings(box, canvas, { theme: "light" })();
      expect(getContext).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reads hex colours and falls back to the MagicRings purple", () => {
    expect(parseRingColor("#a855f7").map((v) => Math.round(v * 255))).toEqual([168, 85, 247]);
    expect(parseRingColor("#fff")).toEqual([1, 1, 1]);
    expect(parseRingColor("purple")).toEqual([0.66, 0.33, 0.97]);
  });

  it("blends light-theme rings in sRGB and dark-theme glow in linear light", () => {
    const light = ringSettings({ theme: "light", color: "#a855f7" });
    const dark = ringSettings({ theme: "dark", color: "#a855f7" });
    expect(light.light).toBe(true);
    expect(dark.light).toBe(false);
    expect(dark.color[0]).toBeLessThan(light.color[0]);
  });

  it("keeps settings inside safe limits", () => {
    const s = ringSettings({ ringCount: 99, glow: 9, tilt: 200, opacity: 4, motion: "ripple" });
    expect(s.ringCount).toBe(12);
    expect(s.glow).toBe(3);
    expect(s.tilt).toBe(80);
    expect(s.opacity).toBe(1);
    expect(s.motion).toBe("ripple");
    expect(ringSettings({}).motion).toBe("pulse");
  });
});
