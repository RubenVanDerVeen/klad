import { listDir, readFile, themesDir } from "./fileio";
import type { DirEntry } from "./fileio";

export type Appearance = "light" | "dark";

export const COLOR_KEYS = [
  // base
  "bg", "panel-bg", "fg", "fg-muted", "border", "accent", "hover-bg",
  "code-bg", "heading-border",
  // editor
  "gutter-bg", "gutter-fg", "gutter-active-bg", "gutter-active-fg",
  "caret", "selection-bg",
  // syntax (fixed contract with highlight.ts - names must not change)
  "tok-keyword", "tok-string", "tok-number", "tok-function",
  "tok-interpolated", "tok-escape", "tok-comment", "tok-mono",
  // errors
  "err-bg", "err-border", "err-fg",
] as const;

export type ColorKey = (typeof COLOR_KEYS)[number];
export type Colors = Record<ColorKey, string>;

export interface Theme {
  name: string;
  appearance: Appearance;
  colors: Colors;
}

export const LIGHT_THEME: Theme = {
  name: "Light",
  appearance: "light",
  colors: {
    "bg": "#fcfcfa", "panel-bg": "#f4f4f1", "fg": "#1a1a1a", "fg-muted": "#585858",
    "border": "#dcdce0", "accent": "#0068b8", "hover-bg": "#eeeef0", "code-bg": "#f3f3f0",
    "heading-border": "#e6e6e4",
    "gutter-bg": "#ececef", "gutter-fg": "#3a3a40", "gutter-active-bg": "#fafafa",
    "gutter-active-fg": "#1a1a1a", "caret": "#1a1a1a", "selection-bg": "#b6d3f2",
    "tok-keyword": "#d73948", "tok-string": "#198810", "tok-number": "#b60157",
    "tok-function": "#4b69c6", "tok-interpolated": "#8b41b1", "tok-escape": "#1d6c76",
    "tok-comment": "#74747c", "tok-mono": "#6b6b6f",
    "err-bg": "#fde8e8", "err-border": "#f0c0c0", "err-fg": "#b00000",
  },
};

export const DARK_THEME: Theme = {
  name: "Dark",
  appearance: "dark",
  colors: {
    "bg": "#282c34", "panel-bg": "#21252b", "fg": "#c8ccd4", "fg-muted": "#8b909d",
    "border": "#3e4451", "accent": "#528bff", "hover-bg": "#2c313a", "code-bg": "#2c313a",
    "heading-border": "#3e4451",
    "gutter-bg": "#2e2e34", "gutter-fg": "#5c5c64", "gutter-active-bg": "#33333a",
    "gutter-active-fg": "#d6d6dc", "caret": "#ffffff", "selection-bg": "#264f78",
    "tok-keyword": "#ef7079", "tok-string": "#57c785", "tok-number": "#e695c1",
    "tok-function": "#85a3f5", "tok-interpolated": "#b98ae0", "tok-escape": "#58c5d1",
    "tok-comment": "#8f8f99", "tok-mono": "#9a9aa0",
    "err-bg": "#2e1a1a", "err-border": "#5a2a2a", "err-fg": "#f87171",
  },
};

export const SOLARIZED_LIGHT_THEME: Theme = {
  name: "Solarized Light",
  appearance: "light",
  colors: {
    "bg": "#fdf6e3", "panel-bg": "#eee8d5", "fg": "#586e75", "fg-muted": "#657b83",
    "border": "#ddd6c1", "accent": "#268bd2", "hover-bg": "#eee8d5", "code-bg": "#f2ecdb",
    "heading-border": "#e2dbc6",
    "gutter-bg": "#eee8d5", "gutter-fg": "#93a1a1", "gutter-active-bg": "#fdf6e3",
    "gutter-active-fg": "#586e75", "caret": "#586e75", "selection-bg": "#dceaf5",
    "tok-keyword": "#b58900", "tok-string": "#2aa198", "tok-number": "#d33682",
    "tok-function": "#268bd2", "tok-interpolated": "#6c71c4", "tok-escape": "#cb4b16",
    "tok-comment": "#93a1a1", "tok-mono": "#657b83",
    "err-bg": "#fceee9", "err-border": "#e2938a", "err-fg": "#dc322f",
  },
};

export const GRUVBOX_DARK_THEME: Theme = {
  name: "Gruvbox Dark",
  appearance: "dark",
  colors: {
    "bg": "#282828", "panel-bg": "#32302f", "fg": "#ebdbb2", "fg-muted": "#a89984",
    "border": "#3c3836", "accent": "#83a598", "hover-bg": "#3c3836", "code-bg": "#32302f",
    "heading-border": "#504945",
    "gutter-bg": "#1d2021", "gutter-fg": "#928374", "gutter-active-bg": "#32302f",
    "gutter-active-fg": "#d5c4a1", "caret": "#ebdbb2", "selection-bg": "#44403d",
    "tok-keyword": "#fb4934", "tok-string": "#b8bb26", "tok-number": "#d3869b",
    "tok-function": "#83a598", "tok-interpolated": "#d3869b", "tok-escape": "#8ec07c",
    "tok-comment": "#928374", "tok-mono": "#a89984",
    "err-bg": "#3d2e2e", "err-border": "#cc241d", "err-fg": "#fb4934",
  },
};

export const BUILTIN_THEMES: Theme[] = [
  LIGHT_THEME,
  DARK_THEME,
  SOLARIZED_LIGHT_THEME,
  GRUVBOX_DARK_THEME,
];

const RESERVED_IDS = ["light", "dark", "solarized-light", "gruvbox-dark"];

export function slugifyThemeName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "theme"
  );
}

export function themeId(theme: Theme): string {
  return slugifyThemeName(theme.name);
}

export function isReservedName(name: string): boolean {
  return RESERVED_IDS.includes(slugifyThemeName(name));
}

export function isBuiltinId(id: string): boolean {
  return BUILTIN_THEMES.some((t) => themeId(t) === id);
}

// --- parse / serialize -------------------------------------------------------

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export type ParseResult =
  | { ok: true; theme: Theme }
  | { ok: false; errors: string[] };

export function parseThemeFile(text: string): ParseResult {
  const errors: string[] = [];
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`not valid JSON: ${(e as Error).message}`] };
  }
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
    return { ok: false, errors: ["root must be an object"] };
  }
  const rec = obj as Record<string, unknown>;
  if (rec.format !== 1) {
    errors.push(`format must be 1, got ${JSON.stringify(rec.format)}`);
  }
  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  if (name.length === 0 || name.length > 60) {
    errors.push("name must be 1-60 characters");
  }
  if (rec.appearance !== "light" && rec.appearance !== "dark") {
    errors.push('appearance must be "light" or "dark"');
  }
  if (
    typeof rec.colors !== "object" ||
    rec.colors === null ||
    Array.isArray(rec.colors)
  ) {
    errors.push("colors must be an object");
  } else {
    const colors = rec.colors as Record<string, unknown>;
    for (const key of COLOR_KEYS) {
      const value = colors[key];
      if (typeof value !== "string" || !HEX_RE.test(value)) {
        errors.push(`colors.${key} must be #rrggbb hex`);
      }
    }
    for (const key of Object.keys(colors)) {
      if (!(COLOR_KEYS as readonly string[]).includes(key)) {
        errors.push(`colors has unknown key "${key}"`);
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    theme: {
      name,
      appearance: rec.appearance as Appearance,
      colors: rec.colors as Colors,
    },
  };
}

export function serializeTheme(theme: Theme): string {
  const colors: Record<string, string> = {};
  for (const key of COLOR_KEYS) colors[key] = theme.colors[key];
  return (
    JSON.stringify(
      { format: 1, name: theme.name, appearance: theme.appearance, colors },
      null,
      2,
    ) + "\n"
  );
}

// --- application -------------------------------------------------------------

const DERIVED_KEYS = ["--flash-bg", "--overlay-hover", "--accent-contrast"] as const;

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// WCAG relative luminance; bright accents need dark text on top.
function accentContrast(hex: string): string {
  const lin = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const r = lin(parseInt(hex.slice(1, 3), 16) / 255);
  const g = lin(parseInt(hex.slice(3, 5), 16) / 255);
  const b = lin(parseInt(hex.slice(5, 7), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? "#1a1a1a" : "#ffffff";
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  for (const key of COLOR_KEYS) {
    root.style.setProperty(`--${key}`, theme.colors[key]);
  }
  root.style.setProperty("--flash-bg", hexToRgba(theme.colors["tok-keyword"], 0.18));
  root.style.setProperty("--overlay-hover", hexToRgba(theme.colors.fg, 0.1));
  root.style.setProperty("--accent-contrast", accentContrast(theme.colors.accent));
  root.dataset.theme = theme.appearance;
}

// Part of the public theme-model API per the approved color-themes design;
// applyTheme overwrites all theme vars, so no production caller is needed today.
export function clearAppliedVars(): void {
  const root = document.documentElement;
  for (const key of COLOR_KEYS) {
    root.style.removeProperty(`--${key}`);
  }
  for (const key of DERIVED_KEYS) {
    root.style.removeProperty(key);
  }
}

export function resolveTheme(id: string, customs: Theme[]): Theme {
  return (
    BUILTIN_THEMES.find((t) => themeId(t) === id) ??
    customs.find((t) => themeId(t) === id) ??
    LIGHT_THEME
  );
}

// --- custom theme files ------------------------------------------------------

export async function loadCustomThemes(): Promise<Theme[]> {
  const themes: Theme[] = [];
  let dir: string;
  try {
    dir = await themesDir();
  } catch (e) {
    console.warn("themes: cannot resolve themes dir:", e);
    return themes;
  }
  let entries: DirEntry[];
  try {
    entries = await listDir(dir);
  } catch (e) {
    console.warn("themes: cannot list themes dir:", e);
    return themes;
  }
  for (const entry of entries) {
    if (!entry.name.toLowerCase().endsWith(".json")) continue;
    // DirEntry carries the joined path (house convention, src/tree.ts consumes entry.path).
    const path = entry.path;
    try {
      const doc = await readFile(path);
      const result = parseThemeFile(doc.text);
      if (result.ok) {
        themes.push(result.theme);
      } else {
        console.warn(`themes: skipping invalid theme file ${entry.name}:`, result.errors);
      }
    } catch (e) {
      console.warn(`themes: cannot read ${entry.name}:`, e);
    }
  }
  return themes;
}
