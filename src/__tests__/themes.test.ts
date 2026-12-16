import { describe, expect, it, vi, beforeEach } from "vitest";

// Keep the Tauri API out of the node test env (themes.ts imports ./fileio).
vi.mock("../fileio", () => ({
  themesDir: vi.fn(),
  listDir: vi.fn(),
  readFile: vi.fn(),
}));

import { listDir, readFile, themesDir } from "../fileio";
import {
  BUILTIN_THEMES,
  COLOR_KEYS,
  DARK_THEME,
  GRUVBOX_DARK_THEME,
  LIGHT_THEME,
  SOLARIZED_LIGHT_THEME,
  isBuiltinId,
  isReservedName,
  loadCustomThemes,
  parseThemeFile,
  serializeTheme,
  slugifyThemeName,
  themeId,
} from "../themes";

describe("COLOR_KEYS", () => {
  it("has the 26 theme color keys", () => {
    expect(COLOR_KEYS).toHaveLength(26);
    expect(COLOR_KEYS).toContain("bg");
    expect(COLOR_KEYS).toContain("selection-bg");
    expect(COLOR_KEYS).toContain("tok-keyword");
    expect(COLOR_KEYS).toContain("tok-mono");
    expect(COLOR_KEYS).toContain("err-fg");
  });
});

describe("parseThemeFile", () => {
  it("round-trips every built-in through serializeTheme", () => {
    for (const theme of BUILTIN_THEMES) {
      const result = parseThemeFile(serializeTheme(theme));
      expect(result).toEqual({ ok: true, theme });
    }
  });

  it("rejects invalid JSON", () => {
    expect(parseThemeFile("{oops").ok).toBe(false);
  });

  it("rejects a wrong format version", () => {
    const text = serializeTheme(DARK_THEME).replace('"format": 1', '"format": 2');
    const result = parseThemeFile(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toContain("format");
  });

  it("rejects an empty name", () => {
    const text = serializeTheme(DARK_THEME).replace('"name": "Dark"', '"name": "  "');
    expect(parseThemeFile(text).ok).toBe(false);
  });

  it("rejects an invalid appearance", () => {
    const text = serializeTheme(DARK_THEME).replace('"appearance": "dark"', '"appearance": "blue"');
    expect(parseThemeFile(text).ok).toBe(false);
  });

  it("rejects a missing color key", () => {
    const broken = { ...DARK_THEME, colors: { ...DARK_THEME.colors } };
    delete (broken.colors as Record<string, string>)["gutter-fg"];
    const result = parseThemeFile(serializeTheme(broken));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join("\n")).toContain("gutter-fg");
  });

  it("rejects an unknown color key", () => {
    const text = serializeTheme(DARK_THEME).replace(
      '"err-fg": "#f87171"',
      '"err-fg": "#f87171", "typo-key": "#000000"',
    );
    const result = parseThemeFile(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join("\n")).toContain("typo-key");
  });

  it("rejects non-6-digit hex values", () => {
    for (const bad of ["#fff", "red", "#12345", "#1234567", ""]) {
      const colors = { ...DARK_THEME.colors, bg: bad };
      const text = serializeTheme({ ...DARK_THEME, colors });
      expect(parseThemeFile(text).ok).toBe(false);
    }
  });
});

describe("names and ids", () => {
  it("slugifies theme names", () => {
    expect(slugifyThemeName("My Theme")).toBe("my-theme");
    expect(slugifyThemeName("  Midnight  ++ Blue! ")).toBe("midnight-blue");
    expect(slugifyThemeName("!!!")).toBe("theme");
  });

  it("derives stable ids", () => {
    expect(themeId(SOLARIZED_LIGHT_THEME)).toBe("solarized-light");
    expect(themeId(GRUVBOX_DARK_THEME)).toBe("gruvbox-dark");
    expect(themeId(LIGHT_THEME)).toBe("light");
  });

  it("recognizes reserved and builtin ids case-insensitively", () => {
    expect(isReservedName("Light")).toBe(true);
    expect(isReservedName("LIGHT")).toBe(true);
    expect(isReservedName("My Theme")).toBe(false);
    expect(isBuiltinId("gruvbox-dark")).toBe(true);
    expect(isBuiltinId("my-theme")).toBe(false);
  });
});

describe("loadCustomThemes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns valid themes, skips invalid files and non-json entries", async () => {
    vi.mocked(themesDir).mockResolvedValue("/data/themes");
    vi.mocked(listDir).mockResolvedValue([
      { name: "my-theme.json", path: "/data/themes/my-theme.json" },
      { name: "broken.json", path: "/data/themes/broken.json" },
      { name: "notes.txt", path: "/data/themes/notes.txt" },
    ] as never);
    vi.mocked(readFile).mockImplementation(async (path: string) => {
      if (path.endsWith("my-theme.json")) {
        const custom = { ...DARK_THEME, name: "My Theme" };
        return { text: serializeTheme(custom), encoding: "UTF-8", eol: "LF" } as never;
      }
      return { text: "{broken", encoding: "UTF-8", eol: "LF" } as never;
    });

    const themes = await loadCustomThemes();
    expect(themes).toHaveLength(1);
    expect(themes[0].name).toBe("My Theme");
  });

  it("returns empty when the themes dir cannot be resolved", async () => {
    vi.mocked(themesDir).mockRejectedValue(new Error("no app data dir"));
    await expect(loadCustomThemes()).resolves.toEqual([]);
  });
});
