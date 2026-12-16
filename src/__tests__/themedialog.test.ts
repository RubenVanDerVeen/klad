// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../fileio", () => ({
  themesDir: vi.fn(),
  listDir: vi.fn(),
  readFile: vi.fn(),
  saveFile: vi.fn(),
  deleteFile: vi.fn(),
}));

import { BUILTIN_THEMES, COLOR_KEYS, DARK_THEME, LIGHT_THEME } from "../themes";
import {
  HUMAN_LABELS,
  SWATCH_KEYS,
  buildThemeRows,
  editorNameErrors,
} from "../themeDialog";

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

describe("editorNameErrors", () => {
  const others = [{ ...DARK_THEME, name: "Beach" }];

  it("flags empty names", () => {
    expect(editorNameErrors("", others)).toEqual(["name must be 1-60 characters"]);
  });
  it("flags reserved names case-insensitively", () => {
    expect(editorNameErrors("DARK", others)).toEqual(['"DARK" is a built-in theme name']);
  });
  it("flags duplicate names", () => {
    expect(editorNameErrors("Beach", others)).toEqual(['a theme named "Beach" already exists']);
  });
  it("allows keeping your own name", () => {
    expect(editorNameErrors("Beach", others, "beach")).toEqual([]);
  });
  it("allows fresh names", () => {
    expect(editorNameErrors("Fresh", others)).toEqual([]);
  });
});

describe("HUMAN_LABELS", () => {
  it("labels every color key exactly once", () => {
    expect(Object.keys(HUMAN_LABELS).sort()).toEqual([...COLOR_KEYS].sort());
  });
});
