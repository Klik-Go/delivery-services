// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, currentTheme, THEME_CHANGE_EVENT, themeCookie } from "./theme";

afterEach(() => {
  document.documentElement.className = "";
  document.cookie = "kg_theme=; Max-Age=0; Path=/";
  vi.useRealTimers();
});

describe("theme switching", () => {
  it("builds a year-long, same-site cookie, secure on https", () => {
    expect(themeCookie("dark", true)).toBe(
      "kg_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
    expect(themeCookie("light", false)).not.toContain("Secure");
  });

  it("switches the page to dark and back, remembering the choice", () => {
    vi.useFakeTimers();
    const heard: string[] = [];
    document.documentElement.addEventListener(THEME_CHANGE_EVENT, (e) => {
      heard.push(String((e as CustomEvent<string>).detail));
    });
    applyTheme("dark");
    expect(currentTheme()).toBe("dark");
    expect(document.cookie).toContain("kg_theme=dark");
    expect(document.documentElement.classList.contains("theme-easing")).toBe(true);
    vi.advanceTimersByTime(300);
    expect(document.documentElement.classList.contains("theme-easing")).toBe(false);
    applyTheme("light");
    expect(currentTheme()).toBe("light");
    expect(document.cookie).toContain("kg_theme=light");
    expect(heard).toEqual(["dark", "light"]);
  });
});
