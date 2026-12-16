// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../fileio", () => ({
  themesDir: vi.fn(),
  listDir: vi.fn(),
  readFile: vi.fn(),
}));

import { BUILTIN_THEMES, LIGHT_THEME } from "../themes";
import { SWATCH_KEYS, buildThemeRows } from "../themeDialog";

describe("buildThemeRows", () => {
  it("lists built-ins first, then customs alphabetically", () => {
    const customs = [
      { ...LIGHT_THEME, name: "Zebra" },
      { ...LIGHT_THEME, name: "alpha" },
    ];
    const rows = buildThemeRows(customs);
    expect(rows.map((r) => r.theme.name)).toEqual([
      "Light",
      "Dark",
      "Solarized Light",
      "Gruvbox Dark",
      "alpha",
      "Zebra",
    ]);
    expect(rows[0].custom).toBe(false);
    expect(rows[4].custom).toBe(true);
  });

  it("has an empty custom list without customs", () => {
    expect(buildThemeRows([]).map((r) => r.custom)).toEqual(
      BUILTIN_THEMES.map(() => false),
    );
  });
});

describe("SWATCH_KEYS", () => {
  it("contains the six preview keys", () => {
    expect(SWATCH_KEYS).toEqual([
      "bg",
      "panel-bg",
      "fg",
      "accent",
      "tok-keyword",
      "tok-string",
    ]);
  });
});
