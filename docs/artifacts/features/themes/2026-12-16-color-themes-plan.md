# Color Themes — Implementation Plan

Spec: `docs/artifacts/features/themes/2026-12-16-color-themes-design.md` (approved 2026-12-16).
Branch: `feat/themes`, cut from the default branch. Per-task Conventional Commits (enforced by the tracked `.githooks/commit-msg` hook; activate with `git config core.hooksPath .githooks` if not already active).
Verification commands (from AGENTS.md): frontend `npm test`, backend `cd src-tauri && cargo test`, build `npm run build` (verify the exact script name in `package.json`).

**Versioning:** canonical source `src-tauri/tauri.conf.json` → `version`; shipped work is a user-visible feature → expected **minor bump 0.14.0 → 0.15.0** (sync `package.json`, `src-tauri/Cargo.toml`) at close-out by the documenter. No task below bumps the version — release cutting stays deliberate.

**Branch coherence note:** Tasks 1–4 are independently green; the light/dark switch mechanism only moves to the new theme system in Task 7. Between Task 4 and Task 7 the CSS carries both old and new palettes (attribute-based dark block kept) so no intermediate commit breaks dark mode.

**Conventions for every task:** mirror the existing module style in the file you touch (verified names below come from recon; if a real name differs, follow the file, not this plan). When this plan shows a signature, that signature is the contract — keep it exact.

---

### Task 1: Backend theme-file commands

**Files:**
- Modify: `src-tauri/src/fs_cmds.rs` (new functions + `#[cfg(test)]` tests)
- Modify: `src-tauri/src/main.rs` (command registration, `generate_handler!` list at ~lines 34-47)

**Depends:** none

**Interfaces:**
- Consumes: existing `fs_cmds.rs` module structure and test style (tmp-dir tests at ~line 155+).
- Produces (Rust, registered Tauri commands):
  - `themes_dir(app: tauri::AppHandle) -> Result<std::path::PathBuf, String>` — resolves `app_data_dir()`, joins `themes`, `create_dir_all`, returns the path.
  - `delete_file(path: String) -> Result<(), String>` — removes the file, `Err(msg)` on failure.
  - Testable helper `themes_dir_at(root: &Path) -> PathBuf` and `ensure_themes_dir(root: &Path) -> Result<PathBuf, String>`.

- [ ] **Step 1: Write the failing tests**

Append to the existing `#[cfg(test)] mod tests` in `fs_cmds.rs` (or add a sibling `mod theme_tests`):

```rust
#[test]
fn themes_dir_at_joins_themes_suffix() {
    let root = std::path::Path::new("/tmp/klad-root");
    let dir = themes_dir_at(root);
    assert!(dir.ends_with("themes"));
    assert!(dir.starts_with("/tmp/klad-root"));
}

#[test]
fn ensure_themes_dir_creates_missing_and_is_idempotent() {
    let tmp = std::env::temp_dir()
        .join(format!("klad-themes-test-{}-{}", std::process::id(), line!()));
    let _ = std::fs::remove_dir_all(&tmp);
    let dir = ensure_themes_dir(&tmp).expect("create themes dir");
    assert!(dir.is_dir());
    // second call must succeed and keep the dir
    ensure_themes_dir(&tmp).expect("idempotent");
    assert!(dir.is_dir());
    let _ = std::fs::remove_dir_all(&tmp);
}

#[test]
fn delete_file_removes_existing_file() {
    let tmp = std::env::temp_dir()
        .join(format!("klad-delete-test-{}-{}", std::process::id(), line!()));
    let _ = std::fs::remove_dir_all(&tmp);
    std::fs::create_dir_all(&tmp).unwrap();
    let file = tmp.join("theme.json");
    std::fs::write(&file, "{}").unwrap();
    delete_file(file.to_string_lossy().to_string()).expect("delete ok");
    assert!(!file.exists());
    let _ = std::fs::remove_dir_all(&tmp);
}

#[test]
fn delete_file_errors_on_missing_path() {
    let result = delete_file("/tmp/definitely-missing-klad-theme.json".to_string());
    assert!(result.is_err());
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd src-tauri && cargo test`
Expected: compile FAIL — `themes_dir_at`, `ensure_themes_dir`, `delete_file` not defined.

- [ ] **Step 3: Implement**

Add to `fs_cmds.rs` (mirror the file's existing imports; `tauri::Manager` is needed for `.path()` — it is already imported in `main.rs`; import it here too):

```rust
pub fn themes_dir_at(root: &std::path::Path) -> std::path::PathBuf {
    root.join("themes")
}

pub fn ensure_themes_dir(root: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let dir = themes_dir_at(root);
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create themes dir {}: {}", dir.display(), e))?;
    Ok(dir)
}

#[tauri::command]
pub fn themes_dir(app: tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {}", e))?;
    ensure_themes_dir(&data_dir)
}

#[tauri::command]
pub fn delete_file(path: String) -> Result<(), String> {
    std::fs::remove_file(&path)
        .map_err(|e| format!("failed to delete {}: {}", path, e))
}
```

Register both in `src-tauri/src/main.rs` inside `tauri::generate_handler![ ... ]` (append after `fs_cmds::get_startup_file`):

```rust
    fs_cmds::themes_dir,
    fs_cmds::delete_file,
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd src-tauri && cargo test`
Expected: all tests PASS, including the 4 new ones. Also `cargo check` emits no warnings about unused code.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/fs_cmds.rs src-tauri/src/main.rs
git commit -m "feat(backend): add themes_dir and delete_file commands"
```

---

### Task 2: Theme model, built-ins, CSS-var application, IPC wrappers

**Files:**
- Create: `src/themes.ts`
- Modify: `src/fileio.ts` (two new wrappers)
- Create: `src/__tests__/themes.test.ts`
- Create: `src/__tests__/themes-apply.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: `src/fileio.ts` existing wrappers `readFile` (returns `{ text, encoding, eol }`), `listDir` (returns entries with `name` and joined `path` fields — verify the exact `DirEntry` type in the file and mirror it), `invoke` import style.
- Produces (TypeScript, `src/themes.ts` — exact signatures):
  - `export type Appearance = "light" | "dark"`
  - `export const COLOR_KEYS: readonly string[]` (26 keys, order: base 9, editor 6, syntax 8, errors 3)
  - `export type ColorKey`, `export type Colors = Record<ColorKey, string>`
  - `export interface Theme { name: string; appearance: Appearance; colors: Colors }`
  - `export const BUILTIN_THEMES: Theme[]` — `LIGHT_THEME`, `DARK_THEME`, `SOLARIZED_LIGHT_THEME`, `GRUVBOX_DARK_THEME` (names: `"Light"`, `"Dark"`, `"Solarized Light"`, `"Gruvbox Dark"`)
  - `parseThemeFile(text: string): { ok: true; theme: Theme } | { ok: false; errors: string[] }`
  - `serializeTheme(theme: Theme): string`
  - `slugifyThemeName(name: string): string`
  - `themeId(theme: Theme): string` (= `slugifyThemeName(theme.name)`)
  - `isBuiltinId(id: string): boolean`
  - `isReservedName(name: string): boolean`
  - `applyTheme(theme: Theme): void`, `clearAppliedVars(): void`
  - `resolveTheme(id: string, customs: Theme[]): Theme`
  - `loadCustomThemes(): Promise<Theme[]>`
- Produces (`src/fileio.ts`): `export function themesDir(): Promise<string>`, `export function deleteFile(path: string): Promise<void>`

- [ ] **Step 1: Write the failing tests**

`src/__tests__/themes.test.ts` (node environment — default):

```ts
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
```

`src/__tests__/themes-apply.test.ts` (jsdom):

```ts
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
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("switches data-theme to light for a light appearance", () => {
    applyTheme(LIGHT_THEME);
    expect(document.documentElement.dataset.theme).toBe("light");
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- themes`
Expected: FAIL — `src/themes.ts` does not exist.

- [ ] **Step 3: Implement `src/fileio.ts` wrappers**

Add next to the existing wrappers (mirror the file's `invoke` import):

```ts
export function themesDir(): Promise<string> {
  return invoke<string>("themes_dir");
}

export function deleteFile(path: string): Promise<void> {
  return invoke<void>("delete_file", { path });
}
```

- [ ] **Step 4: Implement `src/themes.ts`**

```ts
import { listDir, readFile, themesDir } from "./fileio";

export type Appearance = "light" | "dark";

export const COLOR_KEYS = [
  // base
  "bg", "panel-bg", "fg", "fg-muted", "border", "accent", "hover-bg",
  "code-bg", "heading-border",
  // editor
  "gutter-bg", "gutter-fg", "gutter-active-bg", "gutter-active-fg",
  "caret", "selection-bg",
  // syntax (fixed contract with highlight.ts — names must not change)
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

export const RESERVED_IDS = ["light", "dark", "solarized-light", "gruvbox-dark"];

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

const DERIVED_KEYS = ["--flash-bg", "--overlay-hover"] as const;

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  for (const key of COLOR_KEYS) {
    root.style.setProperty(`--${key}`, theme.colors[key]);
  }
  root.style.setProperty("--flash-bg", hexToRgba(theme.colors["tok-keyword"], 0.18));
  root.style.setProperty("--overlay-hover", hexToRgba(theme.colors.fg, 0.1));
  root.dataset.theme = theme.appearance;
}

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
  let entries;
  try {
    entries = await listDir(dir);
  } catch (e) {
    console.warn("themes: cannot list themes dir:", e);
    return themes;
  }
  for (const entry of entries) {
    if (!entry.name.toLowerCase().endsWith(".json")) continue;
    const path = entry.path; // DirEntry carries the joined path (house convention — src/tree.ts consumes entry.path)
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
```

Notes:
- `listDir`'s `DirEntry` carries a joined `path` field (verified: `src/tree.ts` consumes `entry.path`). If the real shape differs, fall back to `` `${dir}/${entry.name}` `` and keep the test mock in sync.
- If the jsdom test for `--flash-bg` disagrees with the expected string (rounding/format), fix the test to match `hexToRgba`'s exact output — the value must equal `rgba(<r>, <g>, <b>, 0.18)` for `#ef7079`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS (existing suites included; the two new files green).

- [ ] **Step 6: Commit**

```bash
git add src/themes.ts src/fileio.ts src/__tests__/themes.test.ts src/__tests__/themes-apply.test.ts
git commit -m "feat(themes): add theme model, built-ins, and CSS-var application"
```

---

### Task 3: Widen the theme setting

**Files:**
- Modify: `src/settings.ts`
- Modify: `src/__tests__/settings.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: existing `Settings` interface (`theme: "light" | "dark"` at ~line 7), `DEFAULT_SETTINGS`, the parse function (recon calls it `parseSettings` — use the real exported name).
- Produces: `Settings.theme: string` (default `"light"`); parse accepts any non-empty string ≤ 60 chars (trimmed); longer/empty/non-string falls back to the default.

- [ ] **Step 1: Update the failing tests**

In `src/__tests__/settings.test.ts`, replace the existing theme-specific tests (recon: "rejects unknown theme strings" ~lines 30-33, "preserves theme through round-trip" ~lines 41-46) with:

```ts
it("accepts built-in and arbitrary custom theme ids", () => {
  expect(parseSettings('{"theme":"gruvbox-dark"}').theme).toBe("gruvbox-dark");
  expect(parseSettings('{"theme":"My Theme"}').theme).toBe("My Theme");
});

it("trims the theme id", () => {
  expect(parseSettings('{"theme":" my-theme "}').theme).toBe("my-theme");
});

it("falls back to light for empty, oversized, or non-string theme", () => {
  expect(parseSettings('{"theme":""}').theme).toBe("light");
  expect(parseSettings(`{"theme":"${"x".repeat(61)}"}`).theme).toBe("light");
  expect(parseSettings('{"theme":42}').theme).toBe("light");
});

it("preserves the theme through a round-trip", () => {
  const s = parseSettings('{"theme":"solarized-light"}');
  expect(parseSettings(JSON.stringify(s)).theme).toBe("solarized-light");
});
```

(Match the existing tests' style: `parseSettings` takes a raw JSON string — `parseSettings(raw: string | null)` at `src/settings.ts:36` — and round-trips go through `JSON.stringify`. Unknown-id resolution is boot-time behavior, covered in `themes-apply.test.ts` from Task 2.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- settings`
Expected: FAIL — the new expectations fail against the `"light" | "dark"` whitelist.

- [ ] **Step 3: Implement**

In `src/settings.ts`:

```ts
export interface Settings {
  wrap: boolean;
  zoom: number;
  previewZoom: number;
  fontFamily: string;
  fontSize: number;
  theme: string; // theme id: built-in slug or custom theme slug
}
```

Replace the parse line `if (obj.theme === "light" || obj.theme === "dark") out.theme = obj.theme;` with:

```ts
if (typeof obj.theme === "string") {
  const trimmed = obj.theme.trim();
  if (trimmed.length > 0 && trimmed.length <= 60) out.theme = trimmed;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS. Note: `src/main.ts` still compiles — `applyTheme()` there only sets `dataset.theme`, and `settings.theme === "dark"` comparisons still type-check against `string`. If the compiler flags the `toggleTheme(on)` branch assigning to `settings.theme`, that's fine — it assigns a string literal; no change needed yet (Task 7 removes it).

- [ ] **Step 5: Commit**

```bash
git add src/settings.ts src/__tests__/settings.test.ts
git commit -m "feat(settings): widen theme setting to arbitrary theme ids"
```

---

### Task 4: Migrate styles.css to the full theme var set and refresh palettes

**Files:**
- Modify: `src/styles.css`

**Depends:** none

**Interfaces:**
- Consumes: the 26 CSS custom property names + 2 derived names (`--flash-bg`, `--overlay-hover`) defined in the spec / Task 2 (`COLOR_KEYS`).
- Produces: a styles.css whose component rules consume only vars (plus the allowed exceptions below); refreshed `:root` light palette; refreshed `[data-theme="dark"]` palette (kept until Task 7 removes it).

- [ ] **Step 1: Replace the `:root` block (lines ~1-21)**

```css
:root {
  /* Theme palette (light) — runtime themes override these via inline vars (src/themes.ts). */
  --bg: #fcfcfa;
  --panel-bg: #f4f4f1;
  --fg: #1a1a1a;
  --fg-muted: #585858;
  --border: #dcdce0;
  --accent: #0068b8;
  --hover-bg: #eeeef0;
  --code-bg: #f3f3f0;
  --heading-border: #e6e6e4;
  --gutter-bg: #ececef;
  --gutter-fg: #3a3a40;
  --gutter-active-bg: #fafafa;
  --gutter-active-fg: #1a1a1a;
  --caret: #1a1a1a;
  --selection-bg: #b6d3f2;
  --err-bg: #fde8e8;
  --err-border: #f0c0c0;
  --err-fg: #b00000;
  /* Derived at runtime by src/themes.ts; fallbacks for the pre-JS paint. */
  --flash-bg: rgba(213, 57, 72, 0.18);
  --overlay-hover: rgba(0, 0, 0, 0.08);
  /* Syntax token palette: light = typst.app (authoritative), dark = derived. */
  --tok-keyword: #d73948;
  --tok-string: #198810;
  --tok-number: #b60157;
  --tok-function: #4b69c6;
  --tok-interpolated: #8b41b1;
  --tok-escape: #1d6c76;
  --tok-comment: #74747c;
  --tok-mono: #6b6b6f;
  color-scheme: light;
}
```

- [ ] **Step 2: Replace the `[data-theme="dark"]` block (lines ~23-42) with the refreshed dark palette**

```css
[data-theme="dark"] {
  --bg: #282c34;
  --panel-bg: #21252b;
  --fg: #c8ccd4;
  --fg-muted: #8b909d;
  --border: #3e4451;
  --accent: #528bff;
  --hover-bg: #2c313a;
  --code-bg: #2c313a;
  --heading-border: #3e4451;
  --gutter-bg: #2e2e34;
  --gutter-fg: #5c5c64;
  --gutter-active-bg: #33333a;
  --gutter-active-fg: #d6d6dc;
  --caret: #ffffff;
  --selection-bg: #264f78;
  --err-bg: #2e1a1a;
  --err-border: #5a2a2a;
  --err-fg: #f87171;
  --flash-bg: rgba(239, 112, 121, 0.18);
  --overlay-hover: rgba(200, 204, 212, 0.1);
  --tok-keyword: #ef7079;
  --tok-string: #57c785;
  --tok-number: #e695c1;
  --tok-function: #85a3f5;
  --tok-interpolated: #b98ae0;
  --tok-escape: #58c5d1;
  --tok-comment: #8f8f99;
  --tok-mono: #9a9aa0;
  color-scheme: dark;
}
```

(Values mirror Task 2's `DARK_THEME` — keep them identical.)

- [ ] **Step 3: Fold the hardcoded colors into vars**

Apply these replacements. In every case: find the paired light/dark rules at the cited lines, delete the theme-specific duplication, and keep ONE rule using vars. Mirror the selectors that actually exist in the file — the selectors below are the recon's best reading:

Gutters (~lines 428-446):
```css
#editor .cm-gutters {
  background: var(--gutter-bg);
  color: var(--gutter-fg);
}
#editor .cm-activeLineGutter {
  background: var(--gutter-active-bg);
  color: var(--gutter-active-fg);
}
```

Caret and selection (~lines 422-425 — currently dark-only; generalize so light is explicit too):
```css
#editor .cm-cursor {
  border-left-color: var(--caret);
}
#editor .cm-selectionBackground,
#editor .cm-content ::selection {
  background: var(--selection-bg);
}
```
(If the existing dark rules use other selectors — e.g. `.cm-cursor, .cm-dropCursor` or `::selection` variants — port exactly those selectors to vars.)

Preview error bar + plot/mermaid errors (~lines 226-236, 319-356):
```css
#preview-error {
  background: var(--err-bg);
  border: 1px solid var(--err-border);
  color: var(--err-fg);
}
.plot-error,
.mermaid-error {
  border: 1px solid var(--err-border);
  color: var(--err-fg);
}
```
(Port the existing border-radius/padding etc. unchanged; only colors become vars. The `.plot-error`/`.mermaid-error` rgba border ~226-227 becomes `var(--err-border)`.)

Hover overlays (~lines 305, 349, 356 — cm-panel button hover and the preview-error close button hover):
```css
/* replace rgba(128,128,128,.18) / rgba(0,0,0,.08) / rgba(255,255,255,.08) hovers with: */
background: var(--overlay-hover);
```

Typst zoom strip (~lines 530-550): replace `#ffffff`/`#d9d9de`/`#efeff2` (light) and `#232327`/`#33333a` (dark) with `var(--panel-bg)`, `var(--border)`, `var(--hover-bg)` respectively (match each hardcoded value's role: background → `--panel-bg`, border → `--border`, hover/active → `--hover-bg`); delete the dark-only duplicate rules.

Jump marker (~line 579): `#d73948` → `var(--accent)`.
Flash keyframe (~line 570): `rgba(213,57,72,.18)` → `var(--flash-bg)`.

**Stays hardcoded on purpose** (do not var-ify): `dialog` box-shadow `rgba(0,0,0,0.2)` (~109), `.typst-page` background `#fff` (add the comment `/* paper stays white: Typst SVG text is baked black */`), the `.typst-page` shadows, and the `color-scheme` lines.

- [ ] **Step 4: Straggler audit**

Run: `grep -nE '#[0-9a-fA-F]{3,8}|rgba\(' src/styles.css`
Expected hits: only `:root`/`[data-theme="dark"]` palette lines, the dialog shadow, `.typst-page` background/shadows. Any other hit: fold it into the nearest semantic var (or, if it is a shadow, leave it and note it in the commit body).

- [ ] **Step 5: Build and test**

Run: `npm run build` (verify script name in `package.json`) and `npm test`
Expected: build succeeds with no CSS errors; tests PASS (CSS is not unit-tested; the mermaid/settings suites are unaffected).

- [ ] **Step 6: Commit**

```bash
git add src/styles.css
git commit -m "feat(themes): migrate styles.css to theme vars and refresh palettes"
```

---

### Task 5: Theme picker dialog

**Files:**
- Modify: `index.html` (add `themeDialog` markup)
- Create: `src/themeDialog.ts`
- Create: `src/__tests__/themedialog.test.ts`
- Modify: `src/styles.css` (theme list/swatch styles)

**Depends:** Task 1, Task 2, Task 4

**Interfaces:**
- Consumes (from Task 2): `BUILTIN_THEMES`, `Theme`, `applyTheme`, `loadCustomThemes`, `resolveTheme`, `themeId`; from `src/settings.ts`: `Settings`, `saveSettings`.
- Produces:
  - `export function openThemeDialog(options: { settings: Settings; onThemeChanged(themeId: string): void }): Promise<void>` — scans customs, renders the list, live-previews selection, OK persists (`settings.theme` + `saveSettings` + `onThemeChanged`), Cancel re-applies the persisted theme.
  - `export function buildThemeRows(customs: Theme[]): Array<{ theme: Theme; custom: boolean }>`
  - `export const SWATCH_KEYS: readonly string[]` = `["bg", "panel-bg", "fg", "accent", "tok-keyword", "tok-string"]`

- [ ] **Step 1: Write the failing tests**

`src/__tests__/themedialog.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- themedialog`
Expected: FAIL — `src/themeDialog.ts` does not exist.

- [ ] **Step 3: Add the dialog markup to `index.html`**

After the existing `fontDialog` (mirror the file's dialog markup style):

```html
<dialog id="themeDialog">
  <h3>Themes</h3>
  <ul id="themeList" class="theme-list"></ul>
  <div class="dlg-buttons">
    <span class="dlg-spacer"></span>
    <button id="btnThemeOk">OK</button>
    <button id="btnThemeCancel">Cancel</button>
  </div>
</dialog>
```

- [ ] **Step 4: Implement `src/themeDialog.ts`**

```ts
import { Settings, saveSettings } from "./settings";
import {
  BUILTIN_THEMES,
  Theme,
  applyTheme,
  loadCustomThemes,
  resolveTheme,
  themeId,
} from "./themes";

export interface ThemeDialogOptions {
  settings: Settings;
  onThemeChanged(themeId: string): void;
}

export const SWATCH_KEYS = [
  "bg",
  "panel-bg",
  "fg",
  "accent",
  "tok-keyword",
  "tok-string",
] as const;

export function buildThemeRows(
  customs: Theme[],
): Array<{ theme: Theme; custom: boolean }> {
  const rows = BUILTIN_THEMES.map((theme) => ({ theme, custom: false }));
  const sorted = [...customs].sort((a, b) => a.name.localeCompare(b.name));
  return [...rows, ...sorted.map((theme) => ({ theme, custom: true }))];
}

function renderSwatches(theme: Theme): HTMLElement {
  const box = document.createElement("span");
  box.className = "theme-swatches";
  for (const key of SWATCH_KEYS) {
    const chip = document.createElement("span");
    chip.className = "theme-swatch";
    chip.style.background = theme.colors[key];
    chip.title = key;
    box.appendChild(chip);
  }
  return box;
}

export async function openThemeDialog(options: ThemeDialogOptions): Promise<void> {
  const dlg = document.getElementById("themeDialog") as HTMLDialogElement;
  const list = document.getElementById("themeList") as HTMLUListElement;

  const customs = await loadCustomThemes();
  const persisted = resolveTheme(options.settings.theme, customs);
  let candidate = persisted;

  list.replaceChildren();
  for (const row of buildThemeRows(customs)) {
    const li = document.createElement("li");
    li.className = "theme-row";
    li.tabIndex = 0;
    const label = document.createElement("span");
    label.className = "theme-row-name";
    label.textContent = row.theme.name;
    li.appendChild(label);
    li.appendChild(renderSwatches(row.theme));
    const select = () => {
      candidate = row.theme;
      for (const other of list.querySelectorAll(".theme-row")) {
        other.classList.toggle("selected", other === li);
      }
      applyTheme(candidate);
    };
    li.addEventListener("click", select);
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select();
      }
    });
    li.addEventListener("dblclick", () => {
      select();
      finish(true);
    });
    if (themeId(row.theme) === themeId(persisted)) {
      li.classList.add("selected");
    }
    list.appendChild(li);
  }

  const finish = (save: boolean) => {
    if (save) {
      options.settings.theme = themeId(candidate);
      saveSettings(options.settings);
      options.onThemeChanged(options.settings.theme);
    } else {
      applyTheme(persisted);
    }
    dlg.close();
  };

  document.getElementById("btnThemeOk")!.onclick = () => finish(true);
  document.getElementById("btnThemeCancel")!.onclick = () => finish(false);
  dlg.addEventListener("close", () => {
    // safety net: if closed without a button (Esc), revert the preview
    if (options.settings.theme !== themeId(candidate)) applyTheme(persisted);
  });
  dlg.showModal();
}
```

(The `finish` closure is referenced by the `dblclick` handler before its textual declaration — that is fine: the handler only runs after `finish` is initialized. Do not rename it `confirm`, which shadows `window.confirm`.)

- [ ] **Step 5: Add the dialog styles to `src/styles.css`**

```css
/* Theme dialog */
.theme-list {
  list-style: none;
  margin: 0;
  padding: 4px;
  max-height: 40vh;
  overflow-y: auto;
  min-width: 320px;
}
.theme-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 8px;
  border-radius: 4px;
  cursor: pointer;
}
.theme-row:hover {
  background: var(--hover-bg);
}
.theme-row.selected {
  background: var(--hover-bg);
  outline: 1px solid var(--accent);
}
.theme-swatches {
  display: inline-flex;
  gap: 2px;
}
.theme-swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid var(--border);
  display: inline-block;
}
.dlg-spacer {
  flex: 1;
}
```

(If `.dlg-buttons` is not already a flex row, add `display: flex; gap: 8px;` to it — check its current definition at ~styles.css:106-123 and only add what's missing.)

- [ ] **Step 6: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (themedialog suite + all existing).

- [ ] **Step 7: Commit**

```bash
git add index.html src/themeDialog.ts src/__tests__/themedialog.test.ts src/styles.css
git commit -m "feat(themes): add theme picker dialog"
```

---

### Task 6: Theme editor, import, export, delete

**Files:**
- Modify: `index.html` (action buttons in `themeDialog`, `themeEditorDialog`, `confirmBox` markup)
- Modify: `src/dialogs.ts` (add `confirmBox`)
- Modify: `src/themeDialog.ts` (actions + editor dialog logic)
- Modify: `src/styles.css` (editor dialog styles)
- Modify: `src/__tests__/themedialog.test.ts` (extend)

**Depends:** Task 5

**Interfaces:**
- Consumes (Task 2): `parseThemeFile`, `serializeTheme`, `isReservedName`, `slugifyThemeName`, `themeId`, `Theme`, `applyTheme`; `src/fileio.ts`: `themesDir()`, `deleteFile(path)`, `readFile(path)`, `saveFile(path, text, encoding, eol)`; `src/dialogs.ts` existing `showError(message: string)`; `@tauri-apps/plugin-dialog` `open`/`save` (already imported in `src/main.ts` — import the same way here).
- Produces:
  - `export function confirmBox(message: string): Promise<boolean>` (in `src/dialogs.ts`)
  - `export function editorNameErrors(name: string, otherThemes: Theme[], ownSlug?: string): string[]` (in `src/themeDialog.ts`)
  - `export const HUMAN_LABELS: Record<string, string>` — human label per color key (in `src/themeDialog.ts`)
  - Picker gains `New…`, `Import…`, `Edit…`, `Export…`, `Delete` buttons (the last three enabled only when a custom theme is selected).

- [ ] **Step 1: Write the failing tests**

Append to `src/__tests__/themedialog.test.ts`:

```ts
import {
  COLOR_KEYS,
  DARK_THEME,
} from "../themes";
import { HUMAN_LABELS, editorNameErrors } from "../themeDialog";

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- themedialog`
Expected: FAIL — `editorNameErrors`, `HUMAN_LABELS` not exported.

- [ ] **Step 3: Add markup to `index.html`**

In `themeDialog`, insert before the `.dlg-spacer` span:

```html
    <button id="btnThemeNew">New…</button>
    <button id="btnThemeImport">Import…</button>
    <button id="btnThemeEdit">Edit…</button>
    <button id="btnThemeExport">Export…</button>
    <button id="btnThemeDelete">Delete</button>
```

Add after `themeDialog`:

```html
<dialog id="themeEditorDialog">
  <h3 id="themeEditorTitle">Theme</h3>
  <p>
    <label>Name <input id="themeNameInput" type="text" maxlength="60" /></label>
    <label>Appearance
      <select id="themeAppearanceSel">
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  </p>
  <fieldset id="themeColorsBase"><legend>Base</legend></fieldset>
  <fieldset id="themeColorsEditor"><legend>Editor</legend></fieldset>
  <fieldset id="themeColorsSyntax"><legend>Syntax</legend></fieldset>
  <fieldset id="themeColorsErrors"><legend>Errors</legend></fieldset>
  <p class="theme-editor-hint">Changes preview live. Cancel reverts.</p>
  <div class="dlg-buttons">
    <span class="dlg-spacer"></span>
    <button id="btnThemeEditorSave">Save</button>
    <button id="btnThemeEditorCancel">Cancel</button>
  </div>
</dialog>

<dialog id="confirmBox">
  <p id="confirmBoxText"></p>
  <div class="dlg-buttons">
    <span class="dlg-spacer"></span>
    <button id="btnConfirmOk">OK</button>
    <button id="btnConfirmCancel">Cancel</button>
  </div>
</dialog>
```

- [ ] **Step 4: Implement `confirmBox` in `src/dialogs.ts`**

Mirror `errorBox`'s existing structure and styling hooks:

```ts
export function confirmBox(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = document.getElementById("confirmBox") as HTMLDialogElement;
    document.getElementById("confirmBoxText")!.textContent = message;
    const done = (value: boolean) => {
      dlg.close();
      resolve(value);
    };
    document.getElementById("btnConfirmOk")!.onclick = () => done(true);
    document.getElementById("btnConfirmCancel")!.onclick = () => done(false);
    dlg.showModal();
  });
}
```

- [ ] **Step 5: Implement the editor + actions in `src/themeDialog.ts`**

Add imports: `parseThemeFile`, `serializeTheme`, `isReservedName`, `slugifyThemeName`, `ColorKey`, `isBuiltinId` from `./themes`; `themesDir`, `deleteFile`, `readFile`, `saveFile` from `./fileio`; `confirmBox`, `showError` from `./dialogs` (the existing error helper is `showError(message: string)` at `src/dialogs.ts:24`); `open as openDialog, save as saveDialog` from `@tauri-apps/plugin-dialog` (match `src/main.ts:2`'s import style).

```ts
export const HUMAN_LABELS: Record<string, string> = {
  "bg": "Background",
  "panel-bg": "Panel background",
  "fg": "Text",
  "fg-muted": "Muted text",
  "border": "Border",
  "accent": "Accent",
  "hover-bg": "Hover background",
  "code-bg": "Code background",
  "heading-border": "Heading border",
  "gutter-bg": "Gutter background",
  "gutter-fg": "Gutter text",
  "gutter-active-bg": "Active gutter background",
  "gutter-active-fg": "Active gutter text",
  "caret": "Caret",
  "selection-bg": "Selection",
  "tok-keyword": "Keyword",
  "tok-string": "String",
  "tok-number": "Number",
  "tok-function": "Function name",
  "tok-interpolated": "Interpolated",
  "tok-escape": "Escape",
  "tok-comment": "Comment",
  "tok-mono": "Monospace",
  "err-bg": "Error background",
  "err-border": "Error border",
  "err-fg": "Error text",
};

const EDITOR_FIELDSETS: Array<{ el: string; keys: readonly string[] }> = [
  { el: "themeColorsBase", keys: COLOR_KEYS.slice(0, 9) },
  { el: "themeColorsEditor", keys: COLOR_KEYS.slice(9, 15) },
  { el: "themeColorsSyntax", keys: COLOR_KEYS.slice(15, 23) },
  { el: "themeColorsErrors", keys: COLOR_KEYS.slice(23, 26) },
];

export function editorNameErrors(
  name: string,
  otherThemes: Theme[],
  ownSlug?: string,
): string[] {
  const errors: string[] = [];
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 60) {
    errors.push("name must be 1-60 characters");
    return errors;
  }
  if (isReservedName(trimmed)) {
    errors.push(`"${trimmed}" is a built-in theme name`);
  }
  const slug = slugifyThemeName(trimmed);
  if (
    slug !== ownSlug &&
    otherThemes.some((t) => slugifyThemeName(t.name) === slug)
  ) {
    errors.push(`a theme named "${trimmed}" already exists`);
  }
  return errors;
}

interface EditorOptions {
  seed: Theme;
  /** the custom theme being edited, or null for a new theme */
  original: Theme | null;
  /** all other custom themes (for duplicate-name checks) */
  others: Theme[];
  onSaved(theme: Theme): void;
  onCancelled(): void;
}

function openThemeEditor(opts: EditorOptions): void {
  const dlg = document.getElementById("themeEditorDialog") as HTMLDialogElement;
  const title = document.getElementById("themeEditorTitle")!;
  const nameInput = document.getElementById("themeNameInput") as HTMLInputElement;
  const appearanceSel = document.getElementById("themeAppearanceSel") as HTMLSelectElement;
  const candidate: Theme = {
    name: opts.seed.name,
    appearance: opts.seed.appearance,
    colors: { ...opts.seed.colors },
  };

  title.textContent = opts.original ? `Edit "${opts.original.name}"` : "New Theme";
  nameInput.value = candidate.name;
  appearanceSel.value = candidate.appearance;
  for (const fs of EDITOR_FIELDSETS) {
    const fieldset = document.getElementById(fs.el)!;
    fieldset.replaceChildren();
    for (const key of fs.keys) {
      const input = document.createElement("input");
      input.type = "color";
      input.value = candidate.colors[key as ColorKey];
      input.addEventListener("input", () => {
        candidate.colors[key as ColorKey] = input.value;
        applyTheme(candidate);
      });
      const label = document.createElement("label");
      label.textContent = `${HUMAN_LABELS[key]} `;
      label.appendChild(input);
      fieldset.appendChild(label);
    }
  }
  nameInput.addEventListener("input", () => {
    candidate.name = nameInput.value;
  });
  appearanceSel.addEventListener("change", () => {
    candidate.appearance = appearanceSel.value as Theme["appearance"];
    applyTheme(candidate);
  });

  const save = async () => {
    const errors = editorNameErrors(candidate.name, opts.others, opts.original ? themeId(opts.original) : undefined);
    if (errors.length > 0) {
      showError(`Invalid theme name: ${errors.join("\n")}`);
      return;
    }
    try {
      const dir = await themesDir();
      const path = `${dir}/${slugifyThemeName(candidate.name)}.json`;
      await saveFile(path, serializeTheme(candidate), "UTF-8", "LF");
      if (opts.original && themeId(opts.original) !== slugifyThemeName(candidate.name)) {
        await deleteFile(`${dir}/${themeId(opts.original)}.json`);
      }
      opts.onSaved(candidate);
      dlg.close();
    } catch (e) {
      showError(`Could not save theme: ${String(e)}`);
    }
  };

  document.getElementById("btnThemeEditorSave")!.onclick = () => void save();
  document.getElementById("btnThemeEditorCancel")!.onclick = () => {
    opts.onCancelled();
    dlg.close();
  };
  dlg.showModal();
}
```

Then **replace Task 5's entire `openThemeDialog` function** with this version (adds the action buttons, a re-scanable list, and the custom-selection state; the OK/Cancel/Esc semantics are unchanged):

```ts
export async function openThemeDialog(options: ThemeDialogOptions): Promise<void> {
  const dlg = document.getElementById("themeDialog") as HTMLDialogElement;
  const list = document.getElementById("themeList") as HTMLUListElement;

  let customs: Theme[] = [];
  let persisted: Theme = BUILTIN_THEMES[0];
  let candidate: Theme = persisted;
  let selectedCustom = false;
  let finished = false;

  const setActionState = () => {
    for (const id of ["btnThemeEdit", "btnThemeExport", "btnThemeDelete"]) {
      (document.getElementById(id) as HTMLButtonElement).disabled = !selectedCustom;
    }
  };

  const select = (row: { theme: Theme; custom: boolean }, li: HTMLElement) => {
    candidate = row.theme;
    selectedCustom = row.custom;
    for (const other of list.querySelectorAll(".theme-row")) {
      (other as HTMLElement).classList.toggle("selected", other === li);
    }
    setActionState();
    applyTheme(candidate);
  };

  const renderList = () => {
    list.replaceChildren();
    for (const row of buildThemeRows(customs)) {
      const li = document.createElement("li");
      li.className = "theme-row";
      li.tabIndex = 0;
      const label = document.createElement("span");
      label.className = "theme-row-name";
      label.textContent = row.theme.name;
      li.appendChild(label);
      li.appendChild(renderSwatches(row.theme));
      li.addEventListener("click", () => select(row, li));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select(row, li);
        }
      });
      li.addEventListener("dblclick", () => {
        select(row, li);
        finish(true);
      });
      if (themeId(row.theme) === themeId(candidate)) {
        li.classList.add("selected");
        selectedCustom = row.custom;
      }
      list.appendChild(li);
    }
    setActionState();
  };

  const finish = (save: boolean) => {
    if (save) {
      options.settings.theme = themeId(candidate);
      saveSettings(options.settings);
      finished = true;
      options.onThemeChanged(options.settings.theme);
    } else {
      applyTheme(persisted);
    }
    dlg.close();
  };

  const refresh = async () => {
    customs = await loadCustomThemes();
    persisted = resolveTheme(options.settings.theme, customs);
    const stillThere = buildThemeRows(customs).find(
      (r) => themeId(r.theme) === themeId(candidate),
    );
    if (stillThere) {
      candidate = stillThere.theme;
      selectedCustom = stillThere.custom;
    } else {
      // candidate was deleted (or renamed away): fall back
      candidate = persisted;
      selectedCustom = false;
      if (themeId(persisted) !== options.settings.theme) {
        // the persisted theme itself is gone: persist the fallback
        options.settings.theme = themeId(persisted);
        saveSettings(options.settings);
        options.onThemeChanged(options.settings.theme);
      }
      applyTheme(persisted);
    }
    renderList();
  };

  customs = await loadCustomThemes();
  persisted = resolveTheme(options.settings.theme, customs);
  candidate = persisted;
  selectedCustom = !isBuiltinId(options.settings.theme);
  renderList();

  document.getElementById("btnThemeNew")!.onclick = () => {
    openThemeEditor({
      seed: { ...candidate, name: "New Theme", colors: { ...candidate.colors } },
      original: null,
      others: customs,
      onSaved: (theme) => {
        options.settings.theme = themeId(theme);
        saveSettings(options.settings);
        candidate = theme;
        persisted = theme;
        void refresh();
      },
      onCancelled: () => applyTheme(candidate),
    });
  };
  document.getElementById("btnThemeEdit")!.onclick = () => {
    if (!selectedCustom) return;
    openThemeEditor({
      seed: { ...candidate, colors: { ...candidate.colors } },
      original: candidate,
      others: customs.filter((t) => themeId(t) !== themeId(candidate)),
      onSaved: (theme) => {
        options.settings.theme = themeId(theme);
        saveSettings(options.settings);
        candidate = theme;
        persisted = theme;
        void refresh();
      },
      onCancelled: () => applyTheme(candidate),
    });
  };
  document.getElementById("btnThemeExport")!.onclick = async () => {
    if (!selectedCustom) return;
    const path = await saveDialog({ defaultPath: `${themeId(candidate)}.json` });
    if (!path) return;
    try {
      await saveFile(path, serializeTheme(candidate), "UTF-8", "LF");
    } catch (e) {
      showError(`Could not export theme: ${String(e)}`);
    }
  };
  document.getElementById("btnThemeImport")!.onclick = async () => {
    const picked = await openDialog({
      filters: [{ name: "Theme files", extensions: ["json"] }],
      multiple: false,
    });
    const path = typeof picked === "string" ? picked : undefined;
    if (!path) return;
    try {
      const doc = await readFile(path);
      const result = parseThemeFile(doc.text);
      if (!result.ok) {
        showError(`Invalid theme file: ${result.errors.join("\n")}`);
        return;
      }
      if (isReservedName(result.theme.name)) {
        showError(`Invalid theme name: "${result.theme.name}" is a built-in theme name`);
        return;
      }
      if (
        customs.some((t) => themeId(t) === themeId(result.theme))
      ) {
        showError(`Theme exists: a theme named "${result.theme.name}" already exists`);
        return;
      }
      const dir = await themesDir();
      const target = `${dir}/${slugifyThemeName(result.theme.name)}.json`;
      await saveFile(target, serializeTheme(result.theme), "UTF-8", "LF");
      await refresh();
    } catch (e) {
      showError(`Could not import theme: ${String(e)}`);
    }
  };
  document.getElementById("btnThemeDelete")!.onclick = async () => {
    if (!selectedCustom) return;
    const confirmed = await confirmBox(`Delete theme "${candidate.name}"?`);
    if (!confirmed) return;
    try {
      const dir = await themesDir();
      await deleteFile(`${dir}/${themeId(candidate)}.json`);
      await refresh();
    } catch (e) {
      showError(`Could not delete theme: ${String(e)}`);
    }
  };

  document.getElementById("btnThemeOk")!.onclick = () => finish(true);
  document.getElementById("btnThemeCancel")!.onclick = () => finish(false);
  dlg.addEventListener("close", () => {
    // safety net: if closed without a button (Esc), revert the preview
    if (!finished && options.settings.theme !== themeId(candidate)) {
      applyTheme(persisted);
    }
  });
  dlg.showModal();
}
```

Hard requirements (verify all of these in review):
- `refresh()` re-renders the list from a fresh `loadCustomThemes()` scan, re-selects the candidate when it still exists, and otherwise falls back to the persisted theme — persisting the fallback when the persisted theme itself was deleted.
- `selectedCustom` updates in `select()` from `row.custom` and disables the three custom-only buttons otherwise.
- **Editor Save persists immediately** (spec: "Save: validates → writes the file → updates `settings.theme` → saves settings → applies"): the `onSaved` handlers update `settings.theme`, call `saveSettings`, and set both `candidate` and `persisted` to the saved theme — so picker OK, picker Cancel, and Esc all stay consistent afterwards (the live preview already applied it).
- `showError(message)` is the existing helper (`src/dialogs.ts:24`); the calls above use it with `"${title}: ${message}"` joins.
- `saveFile`/`readFile` argument shapes must match `src/fileio.ts` exactly (encoding label `"UTF-8"`, eol `"LF"` — labels cross the boundary verbatim).
- Import `open as openDialog, save as saveDialog` from `@tauri-apps/plugin-dialog` exactly as `src/main.ts:2` does.
- `saveDialog`'s option shape must match the plugin version in `package.json` (`defaultPath` vs `defaultPath`/`filters`) — check the existing Save As usage in `src/main.ts`.

- [ ] **Step 6: Add editor styles to `src/styles.css`**

```css
/* Theme editor dialog */
#themeEditorDialog fieldset {
  border: 1px solid var(--border);
  border-radius: 4px;
  margin: 8px 0;
  padding: 6px 10px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px 10px;
  max-height: 45vh;
  overflow-y: auto;
}
#themeEditorDialog fieldset label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
#themeEditorDialog input[type="color"] {
  width: 32px;
  height: 20px;
  padding: 0;
  border: 1px solid var(--border);
  background: none;
}
.theme-editor-hint {
  color: var(--fg-muted);
  font-size: 12px;
}
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `npm test`
Expected: PASS. Also run `npm run build` — expected: compiles (catches import/type errors the unit tests mock away).

- [ ] **Step 8: Commit**

```bash
git add index.html src/dialogs.ts src/themeDialog.ts src/styles.css src/__tests__/themedialog.test.ts
git commit -m "feat(themes): add theme editor, import, export, and delete actions"
```

---

### Task 7: Menu wiring, boot application, retire the CSS dark block

**Files:**
- Modify: `src/menu.ts`
- Modify: `src/main.ts`
- Modify: `src/styles.css` (remove the `[data-theme="dark"]` palette block)

**Depends:** Task 2, Task 3, Task 5, Task 6

**Interfaces:**
- Consumes (Task 2): `applyTheme`, `loadCustomThemes`, `resolveTheme`, `isBuiltinId`; (Task 5): `openThemeDialog(options: { settings: Settings; onThemeChanged(themeId: string): void })`; (Task 3): `Settings.theme: string`.
- Produces: `MenuActions.chooseTheme(): void` replaces `toggleTheme(on: boolean): void`; boot applies the stored theme before the first editor is painted; the dark palette now comes only from `src/themes.ts` via inline vars.

- [ ] **Step 1: Update `src/menu.ts`**

In the `MenuActions` interface (~line 27), replace `toggleTheme(on: boolean): void;` with `chooseTheme(): void;`.
Replace the "Dark Theme" `CheckMenuItem` construction (~lines 110-117) with a plain menu item (mirror how other plain items in that builder are constructed — use the same item shape/property names the file already uses for non-check items):

```ts
// conceptually:
{ label: "Theme…", onClick: () => actions.chooseTheme() }
```

Remove the `checked` state plumbing for the theme (the boolean passed from `main.ts` at ~line 579).

- [ ] **Step 2: Update `src/main.ts`**

Add imports:

```ts
import { applyTheme as applyThemeData, isBuiltinId, loadCustomThemes, resolveTheme } from "./themes";
import { openThemeDialog } from "./themeDialog";
```

Remove the old `applyTheme()` function (~lines 170-173):

```ts
function applyTheme(): void { document.documentElement.dataset.theme = settings.theme; }
```

Replace it with:

```ts
async function applyStoredTheme(): Promise<void> {
  const customs = isBuiltinId(settings.theme) ? [] : await loadCustomThemes();
  applyThemeData(resolveTheme(settings.theme, customs));
}
```

Call `await applyStoredTheme();` during boot **before the first editor is created** — integrate it where boot already awaits startup work (the `getStartupFile` await region); if boot's structure makes that awkward, apply built-ins synchronously first (`if (isBuiltinId(settings.theme)) applyThemeData(resolveTheme(settings.theme, []));`) and then await the custom resolution before showing the window.

Replace the menu wiring (~lines 552-556):

```ts
toggleTheme: (on) => {
  settings.theme = on ? "dark" : "light";
  saveSettings(settings);
  applyTheme();
},
```

with:

```ts
chooseTheme: () => {
  void openThemeDialog({
    settings,
    onThemeChanged: () => activeTab().view.focus(),
  });
},
```

Remove `settings.theme === "dark"` from the `setupMenu(...)` call (~line 579) together with the check-item state removed in `src/menu.ts`.

- [ ] **Step 3: Retire the CSS dark palette block in `src/styles.css`**

Delete the whole `[data-theme="dark"] { ... }` palette block added in Task 4 and replace with:

```css
[data-theme="dark"] {
  color-scheme: dark;
}
```

(`:root` keeps the light palette as the pre-JS fallback; runtime themes supply every value via inline vars from `src/themes.ts`.)

- [ ] **Step 4: Run all tests and build**

Run: `npm test` and `npm run build`
Expected: PASS / success. The mermaid suite must stay green unchanged (custom themes set `data-theme` to their appearance, so `mermaidThemeFor` and its MutationObserver keep working). If `menu.test`-style tests reference `toggleTheme`, update them to `chooseTheme` in the same edit.

- [ ] **Step 5: Commit**

```bash
git add src/menu.ts src/main.ts src/styles.css
git commit -m "feat(themes): wire theme selection into menu and boot"
```

---

### Task 8: Documentation and catalog verification

**Files:**
- Modify: `README.md`
- Modify: `CHANGELOG.md`
- Modify: `AGENTS.md`
- Modify: `docs/artifacts/choices/2026-12-12-highlight-palette-css-vars-decision.md`
- Modify: `docs/artifacts/choices/index.md`

**Depends:** Task 7

**Interfaces:**
- Consumes: the finished feature from Tasks 1-7.
- Produces: user + agent documentation; the AGENTS.md catalog checklist verified; the superseded decision record flipped.

- [ ] **Step 1: Verify every catalog**

Run each and fix the underlying task's file if anything is missing (do not paper over with docs):

```bash
grep -n "themes_dir\|delete_file" src-tauri/src/main.rs   # both registered
grep -n "themesDir\|deleteFile" src/fileio.ts             # both exported
grep -n "themeDialog\|themeEditorDialog\|confirmBox" index.html  # all three dialogs
grep -rn "theme" src-tauri/tauri.conf.json                # empty is CORRECT (no file association by design)
grep -n "core:default\|dialog:default" src-tauri/capabilities/default.json  # existing entries only —
                                                          # themes_dir/delete_file are app commands, NOT plugin
                                                          # permissions, so no capability entry is expected; if the
                                                          # app fails to invoke them at runtime, add whatever
                                                          # permission the error names
npm test
cd src-tauri && cargo test
```

Expected: all greps hit; both test suites pass.

- [ ] **Step 2: Update `README.md`**

Add a "Themes" section (near the font/editor settings documentation; match the README's heading style and language):

- Built-ins: Light, Dark, Solarized Light, Gruvbox Dark.
- Custom themes: Theme dialog → New…, live-preview palette editor (26 colors).
- Storage: JSON files in the app data `themes/` directory; Import…/Export… for sharing.
- A minimal sample file:

```json
{
  "format": 1,
  "name": "My Theme",
  "appearance": "dark",
  "colors": { "bg": "#282828", "...": "all 26 keys, #rrggbb" }
}
```

- Note the Typst preview paper stays white by design.

- [ ] **Step 3: Update `CHANGELOG.md`**

Under `## [Unreleased]` (create the section at the top if absent, Keep a Changelog 1.1.0 style):

```markdown
### Added
- Color theme system: built-in Light, Dark, Solarized Light, and Gruvbox Dark themes
  plus custom themes with a live-preview color editor; custom themes are portable
  JSON files stored in the app data `themes/` directory, with import and export
  via the Theme dialog.
```

- [ ] **Step 4: Update `AGENTS.md`**

Component table — add:

```markdown
| Themes | `src/themes.ts`, `src/themeDialog.ts`, `src-tauri/src/fs_cmds.rs` | Theme definitions, CSS-var application, theme dialogs, theme file commands |
```

Key Facts — add one bullet:

```markdown
- **Themes:** all UI colors are the 26 CSS custom properties applied inline by `src/themes.ts` (the 8 `--tok-*` names are a fixed contract with `src/highlight.ts`); the Typst preview paper stays white.
```

- [ ] **Step 5: Flip the superseded decision record**

In `docs/artifacts/choices/2026-12-12-highlight-palette-css-vars-decision.md`, change the status line (line 3, `- Status: active`) to:

```markdown
- Status: superseded (palette values move to `src/themes.ts` per `docs/artifacts/features/themes/2026-12-16-color-themes-design.md`; the 8 `--tok-*` names remain the fixed contract with `src/highlight.ts`)
```

Then flip the matching `active` → `superseded` for that entry's row in `docs/artifacts/choices/index.md` (the row for `2026-12-12-highlight-palette-css-vars`, ~line 17 — verify by reading the row, don't trust the line number).

- [ ] **Step 6: Commit**

```bash
git add README.md CHANGELOG.md AGENTS.md docs/artifacts/choices/2026-12-12-highlight-palette-css-vars-decision.md docs/artifacts/choices/index.md
git commit -m "docs(themes): document the theme system and update catalogs"
```

---

## Manual smoke checklist (for the final report, run by the orchestrator's reviewer or the user)

1. `npm run dev` (or the project's tauri dev command) → Theme… menu item opens the dialog.
2. Switch through all four built-ins — entire app restyles, mermaid block re-renders only on appearance flip.
3. New… → tweak colors → live preview → Cancel → reverts; Save → theme listed, restart keeps it.
4. Rename an edited theme → old file removed from the themes dir.
5. Export → delete file → Import → round-trips.
6. Delete the active theme → falls back to Light.
