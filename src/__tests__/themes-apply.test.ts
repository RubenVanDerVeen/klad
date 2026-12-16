// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../fileio", () => ({
  themesDir: vi.fn(),
  listDir: vi.fn(),
  readFile: vi.fn(),
}));

import {
  DARK_THEME,
  LIGHT_THEME,
  applyTheme,
  clearAppliedVars,
  resolveTheme,
} from "../themes";

describe("applyTheme", () => {
  it("sets all color vars, derived vars, and data-theme on <html>", () => {
    applyTheme(DARK_THEME);
    const style = document.documentElement.style;
    for (const [key, value] of Object.entries(DARK_THEME.colors)) {
      expect(style.getPropertyValue(`--${key}`)).toBe(value);
    }
    expect(style.getPropertyValue("--flash-bg")).toBe("rgba(239, 112, 121, 0.18)");
    expect(style.getPropertyValue("--overlay-hover")).toBe("rgba(200, 204, 212, 0.1)");
    expect(style.getPropertyValue("--accent-contrast")).toBe("#ffffff");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("switches data-theme to light for a light appearance", () => {
    applyTheme(LIGHT_THEME);
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("derives dark contrast text for bright accents", () => {
    applyTheme({
      ...LIGHT_THEME,
      colors: { ...LIGHT_THEME.colors, accent: "#ffe066" },
    });
    expect(
      document.documentElement.style.getPropertyValue("--accent-contrast"),
    ).toBe("#1a1a1a");
  });
});

describe("clearAppliedVars", () => {
  it("removes only the theme vars", () => {
    applyTheme(DARK_THEME);
    const style = document.documentElement.style;
    style.setProperty("--editor-font-family", "Consolas");
    clearAppliedVars();
    for (const key of Object.keys(DARK_THEME.colors)) {
      expect(style.getPropertyValue(`--${key}`)).toBe("");
    }
    expect(style.getPropertyValue("--flash-bg")).toBe("");
    expect(style.getPropertyValue("--overlay-hover")).toBe("");
    expect(style.getPropertyValue("--accent-contrast")).toBe("");
    expect(style.getPropertyValue("--editor-font-family")).toBe("Consolas");
  });
});

describe("resolveTheme", () => {
  const custom = { ...LIGHT_THEME, name: "My Theme" };
  it("resolves built-ins, customs, and falls back to light", () => {
    expect(resolveTheme("gruvbox-dark", [custom]).name).toBe("Gruvbox Dark");
    expect(resolveTheme("my-theme", [custom])).toEqual(custom);
    expect(resolveTheme("missing", [])).toEqual(LIGHT_THEME);
  });
});
