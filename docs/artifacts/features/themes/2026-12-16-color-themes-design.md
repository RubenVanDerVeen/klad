# Color Themes — Design

Date: 2026-12-16
Status: approved (user-approved design; supersedes one clause of `2026-12-12-highlight-palette-css-vars-decision.md`, see Prior Decisions)

## Summary

Replace the two-mode light/dark switch with a theme system:

- 4 built-in themes: refreshed `light`, `dark`, plus `solarized-light` and `gruvbox-dark`.
- Custom themes: a palette dialog edits every color with live preview; OK persists.
- Custom themes are portable JSON files stored in `<app-data-dir>/themes/`, auto-listed whenever the theme dialog opens. Import (from anywhere) and export (to anywhere) via native file dialogs.
- Themes control every color in the app: chrome, tabs, sidebar, dialogs, editor (gutters, caret, selection), syntax tokens, markdown preview, error bars. The Typst preview paper stays white (text color is baked into the compiled SVG).

## Goals

1. Fix "dull and hard to read": refresh the default light palette, bump dark contrast.
2. Real choice: multiple built-ins plus user-created palettes.
3. Custom colors are first-class: live-preview editor, saved as shareable files.

## Non-goals

- OS `prefers-color-scheme` detection (unchanged behavior: theme is a persisted setting).
- Theming the Typst paper/background (SVG text is compiled black; dark paper makes it unreadable).
- Theme marketplace/online sync; per-file or per-syntax themes; editor font/size per theme (font stays a separate setting).
- File association for theme files (opened via in-app Import, not OS double-click).

## Prior decisions (carried constraints)

| Decision | Effect on this feature |
|---|---|
| `2026-12-12-highlight-palette-css-vars` | **Partially superseded:** the 8 `--tok-*` *names* remain the fixed contract consumed by `highlight.ts` (`var(--tok-*)` HighlightStyle unchanged); palette *values* move from `styles.css` `:root`/`[data-theme="dark"]` into TypeScript theme data, applied as inline CSS custom properties. The documenter flips that decision's status line to superseded at close-out. |
| `2026-12-15-schets-mermaid-theme-klad-side` | Preserved unchanged. `mermaidThemeFor` maps `data-theme="dark" → dark`, else `default`. Custom themes set `data-theme` to their `appearance`, so the mapping and MutationObserver keep working with zero code change. |
| `2026-09-30-workspace-arch-custom-commands` | No `tauri-plugin-fs`. New backend surface = custom `std::fs` commands with injected-path helpers for tests. |
| Typst paper model / zoom strip / error bar decisions | The hardcoded colors belonging to these components fold into theme vars; layout and behavior do not change. |

## Architecture (chosen approach: TS theme registry + CSS-var application)

All themes — built-in and custom — are plain data objects. One function applies a theme:

1. Set each of the 26 color keys as an inline CSS custom property on `document.documentElement` (inline style beats the `:root` fallback).
2. Compute 2 derived vars (`--flash-bg`, `--overlay-hover`) from theme colors.
3. Set `document.documentElement.dataset.theme = appearance` (`light`|`dark`) — drives `color-scheme` CSS rules, scrollbars, and the mermaid observer.

`styles.css` keeps: the refreshed light palette in `:root` (first-paint fallback, no-JS safety), `color-scheme` rules keyed on `[data-theme]`, and all component rules rewritten to consume vars. The `[data-theme="dark"]` palette block is removed (dark values now come from TS). CodeMirror needs **no** compartment or reconfiguration: vars cascade into its DOM.

### Module layout

| Module | Responsibility |
|---|---|
| `src/themes.ts` | `Theme` type, `COLOR_KEYS` (26), 4 built-in palettes, `parseThemeFile`, `serializeTheme`, `validateTheme` rules, `applyTheme`, `clearAppliedVars`, `resolveTheme`, `loadCustomThemes`, `slugifyThemeName`, `RESERVED_NAMES` |
| `src/themeDialog.ts` | Theme picker dialog + palette editor dialog (UI only; follows the `packages.ts` pattern: exported `openThemeDialog({ onThemeChanged })`) |
| `src/settings.ts` | `theme: string` (default `"light"`) — widened from `"light" \| "dark"` |
| `src/main.ts` | Boot: resolve + apply theme before first editor paint; menu wiring `chooseTheme` |
| `src/menu.ts` | Replace the "Dark Theme" `CheckMenuItem` with a "Theme…" `MenuItem`; `MenuActions.toggleTheme` → `chooseTheme` |
| `src/fileio.ts` | New wrappers `themesDir()`, `deleteFile(path)` |
| `src-tauri/src/fs_cmds.rs` | New commands `themes_dir`, `delete_file` + testable path helpers |
| `index.html` | Static markup for `themeDialog` and `themeEditorDialog` |

## Color keys (the theme contract)

26 keys, written as `--<key>` CSS vars (JSON files use the bare key names):

**Base (9):** `bg`, `panel-bg`, `fg`, `fg-muted`, `border`, `accent`, `hover-bg`, `code-bg`, `heading-border`
**Editor (6):** `gutter-bg`, `gutter-fg`, `gutter-active-bg`, `gutter-active-fg`, `caret`, `selection-bg`
**Syntax (8, fixed names per decision record):** `tok-keyword`, `tok-string`, `tok-number`, `tok-function`, `tok-interpolated`, `tok-escape`, `tok-comment`, `tok-mono`
**Errors (3):** `err-bg`, `err-border`, `err-fg`

**Derived (computed in `applyTheme`, not in files):**
- `--flash-bg` = `tok-keyword` at 18% alpha (replaces the hardcoded `rgba(213,57,72,.18)` flash keyframe)
- `--overlay-hover` = `fg` at 10% alpha (replaces translucent gray hovers: cm-panel buttons, preview-error close button)

**Hardcoded-color migration map** (styles.css, current line numbers from recon):
- `.cm-gutters` + activeLineGutter (≈428-446) → the 4 `gutter-*` vars; executor verifies which current value fills which role, keeping today's light/dark relationships (gutter bg slightly offset from editor bg).
- Dark CM caret/selection (≈422-425) and CM-default light values → `caret`, `selection-bg`, explicit for both modes.
- `#preview-error`, `.plot-error`, `.mermaid-error` (≈226-356) → `err-bg/-border/-fg`.
- `.typst-zoom` strip (≈530-550) → `panel-bg` / `border` / `hover-bg`.
- `.typst-jump-marker` (≈579) → `var(--accent)`.
- `cm-flash-fade` keyframe (≈570) → `var(--flash-bg)`.
- Dialog shadows, `.typst-page` background `#fff`, and the paper shadow stay hardcoded (not color semantics).
- Executor greps styles.css for any remaining `#[0-9a-f]{3,6}` / `rgba(` outside the migration map and folds stragglers into the nearest semantic var; anything genuinely non-semantic (shadows) stays.

## Built-in palettes

Values are the target palettes; the executor may micro-adjust for WCAG AA (fg-on-bg and fg-muted-on-bg ≥ 4.5:1; syntax tokens keep canonical hue families). Light syntax tokens stay typst.app per the original decision.

| Key | light (refreshed) | dark | solarized-light | gruvbox-dark |
|---|---|---|---|---|
| bg | #fcfcfa | #282c34 | #fdf6e3 | #282828 |
| panel-bg | #f4f4f1 | #21252b | #eee8d5 | #32302f |
| fg | #1a1a1a | #c8ccd4 | #586e75 | #ebdbb2 |
| fg-muted | #585858 | #8b909d | #657b83 | #a89984 |
| border | #dcdce0 | #3e4451 | #ddd6c1 | #3c3836 |
| accent | #0068b8 | #528bff | #268bd2 | #83a598 |
| hover-bg | #eeeef0 | #2c313a | #eee8d5 | #3c3836 |
| code-bg | #f3f3f0 | #2c313a | #f2ecdb | #32302f |
| heading-border | #e6e6e4 | #3e4451 | #e2dbc6 | #504945 |
| gutter-bg | #ececef | #2e2e34 | #eee8d5 | #1d2021 |
| gutter-fg | #3a3a40 | #5c5c64 | #93a1a1 | #928374 |
| gutter-active-bg | #fafafa | #33333a | #fdf6e3 | #32302f |
| gutter-active-fg | #1a1a1a | #d6d6dc | #586e75 | #d5c4a1 |
| caret | #1a1a1a | #ffffff | #586e75 | #ebdbb2 |
| selection-bg | #b6d3f2 | #264f78 | #dceaf5 | #44403d |
| tok-keyword | #d73948 | #ef7079 | #b58900 | #fb4934 |
| tok-string | #198810 | #57c785 | #2aa198 | #b8bb26 |
| tok-number | #b60157 | #e695c1 | #d33682 | #d3869b |
| tok-function | #4b69c6 | #85a3f5 | #268bd2 | #83a598 |
| tok-interpolated | #8b41b1 | #b98ae0 | #6c71c4 | #d3869b |
| tok-escape | #1d6c76 | #58c5d1 | #cb4b16 | #8ec07c |
| tok-comment | #74747c | #8f8f99 | #93a1a1 | #928374 |
| tok-mono | #6b6b6f | #9a9aa0 | #657b83 | #a89984 |
| err-bg | #fde8e8 | #2e1a1a | #fceee9 | #3d2e2e |
| err-border | #f0c0c0 | #5a2a2a | #e2938a | #cc241d |
| err-fg | #b00000 | #f87171 | #dc322f | #fb4934 |

## Theme file format

One JSON object per file, UTF-8, LF:

```json
{
  "format": 1,
  "name": "My Theme",
  "appearance": "dark",
  "colors": { "bg": "#282828", "...": "all 26 keys" }
}
```

**Validation rules** (reject the file/theme with a specific error otherwise):
- `format` must equal `1`.
- `name`: non-empty string, ≤ 60 chars, trimmed; must not equal a reserved name (`light`, `dark`, `solarized-light`, `gruvbox-dark`) case-insensitively when saving/importing a custom theme.
- `appearance`: `"light"` or `"dark"`.
- `colors`: object containing exactly the 26 keys; each value matches `/^#[0-9a-fA-F]{6}$/` (no 3-digit form, no alpha, no named colors — native `<input type="color">` emits `#rrggbb`, so the strict round-trip is free).
- Extra top-level keys are ignored (forward compatibility); extra `colors` keys are rejected (typos must not silently no-op).

**Serialization** (`serializeTheme`): stable key order (`format`, `name`, `appearance`, then `colors` in `COLOR_KEYS` order), 2-space indent, trailing newline.

**File naming:** `<slugifyThemeName(name)>.json` — lowercase, non-alphanumeric runs → single `-`. Import collision or rename to an existing slug → errorBox, save blocked.

## Storage & backend

Custom themes live in `<app-data-dir>/themes/`. The dialog scans that directory (list + read + validate) every time it opens, plus after import/save/delete — no boot-time cache, the files are the single source of truth. Invalid files are skipped with `console.warn`.

New Rust commands (house style — custom `std::fs`, no plugin):

```rust
// path helper is separate + unit-testable (pkg_cmds pattern: tests inject a temp root)
pub fn themes_dir_at(root: &Path) -> PathBuf;            // root.join("themes")
#[tauri::command] pub fn themes_dir(app) -> Result<PathBuf, String>;      // resolve app_data_dir, create_dir_all, return
#[tauri::command] pub fn delete_file(path: String) -> Result<(), String>; // remove file, Err on failure
```

Registered in `main.rs` `generate_handler!`. Frontend wrappers in `fileio.ts`: `themesDir(): Promise<string>`, `deleteFile(path: string): Promise<void>`. Listing/reading/writing reuse existing `list_dir` / `read_file` / `save_file` (theme files written as UTF-8, LF). Import/export use the existing `@tauri-apps/plugin-dialog` open/save pickers. `delete_file` is unrestricted like `save_file` — same local single-user trust model. Capabilities likely need no change (custom app commands are not plugin permissions); executor verifies and updates `capabilities/default.json` only if required.

## UI

**Menu:** the "Dark Theme" checkbox is replaced by a "Theme…" item (`MenuActions.toggleTheme` → `chooseTheme()`), which opens the theme dialog. Accelerator: executor picks a free one (check existing menu accelerators) or none.

**Theme dialog** (`#themeDialog`, static markup in `index.html`):
- List of all themes: built-ins first (in fixed order), then customs alphabetically. Each row: theme name + 6 swatch chips (`bg`, `panel-bg`, `fg`, `accent`, `tok-keyword`, `tok-string`) rendered from theme data. Selected row highlighted; double-click = select + OK.
- Buttons: `New…`, `Import…` (always); `Edit…`, `Export…`, `Delete` (enabled only for custom themes).
- **Live preview:** selecting a row applies that theme immediately (candidate theme). OK persists the candidate; Cancel re-applies the persisted theme. The palette editor edits the same candidate chain: its Cancel re-applies the theme dialog's current selection, not the persisted theme.

**Palette editor dialog** (`#themeEditorDialog`):
- Name input, appearance select (light/dark), and color inputs grouped in four fieldsets: Base, Editor, Syntax, Errors — 26 native `<input type="color">` rows.
- **Live preview:** every `input` event applies the candidate theme to the whole app immediately (including appearance change → `color-scheme` + mermaid re-render). Hint text in the dialog says so.
- Cancel re-applies the theme dialog's current selection (the candidate). Save: validates (name rules, slug collision) → writes the file → updates `settings.theme` → saves settings → applies. Editing with a changed name writes the new slug and deletes the old file.
- New Theme seeds a deep copy of the currently selected theme with name `"New Theme"`.

**Import:** open picker (`.json` filter) → `read_file` → validate → reserved/duplicate name check → `save_file` into themes dir → refresh list. Failure at any step → `errorBox` with the validation messages.

**Export:** save picker, default filename `<slug>.json` → `save_file` serialized theme.

**Delete:** small confirm via a new `confirmBox(message): Promise<boolean>` helper in `src/dialogs.ts` (mirrors `errorBox` styling) → `delete_file` → refresh; if the deleted theme was active, fall back to `light` and persist.

## Settings change

`Settings.theme: string`, default `"light"`. Parse accepts any non-empty string ≤ 60 chars (unknown ids are not a parse error — resolution falls back at boot). `applyTheme` in `main.ts` is replaced by the `themes.ts` version; boot flow: if the stored id is a built-in, apply synchronously; otherwise `await loadCustomThemes()` → resolve → apply, **before the editor is first painted** (boot already awaits IPC for startup files; integrate accordingly). Missing custom file → silent fallback to `light`.

## Error handling

| Failure | Behavior |
|---|---|
| Invalid theme file on disk / in import | Skipped from list + `console.warn`; import shows `errorBox` with the specific validation errors |
| Name/slug collision (import, rename, new) | `errorBox`, save blocked |
| `themes_dir` / `delete_file` / write failures | `errorBox` with backend error string |
| Active theme file deleted externally | Silent fallback to `light` at boot |

## Testing

**Vitest**
- `src/__tests__/themes.test.ts` (node): `COLOR_KEYS` has the 26 keys; `parseThemeFile` accepts the sample file; rejects: not JSON, wrong `format`, empty name, bad `appearance`, missing color key, extra color key, bad hex (3-digit, named, alpha); `serializeTheme` → `parseThemeFile` round-trip; `slugifyThemeName` cases; reserved-name check.
- `themes-apply.test.ts` (jsdom): `applyTheme` sets all 26 vars + 2 derived vars + `data-theme`; `clearAppliedVars` removes exactly those and leaves `--editor-font-family`; `resolveTheme` picks built-in, custom, and light-fallback.
- `settings.test.ts`: theme round-trips an arbitrary string; default `"light"`; existing light/dark tests updated.
- `themedialog.test.ts` (jsdom, pure helpers): list merge order (built-ins then customs sorted), swatch chip keys.
- `mermaid.test.ts`: unchanged — still pins the mapping (regression guard for the appearance mechanism).

**Rust** (`fs_cmds.rs` tests, temp dirs): `themes_dir_at` joins + parent behavior; `themes_dir` create-if-missing via injected root helper; `delete_file` removes an existing file; errors on a missing path.

**Manual checklist:** switch all 4 built-ins; create custom, live-edit, Cancel reverts; Save + restart persists; rename writes new file + removes old; export → delete → import round-trip; delete active theme falls back to light; mermaid block re-renders on appearance flip only.

## Catalog updates (AGENTS.md checklist)

- `src-tauri/src/main.rs`: register `themes_dir`, `delete_file`.
- `src/fileio.ts`: `themesDir`, `deleteFile` wrappers.
- `src-tauri/capabilities/default.json`: only if verification shows a permission is required.
- `index.html`: `themeDialog` + `themeEditorDialog` markup.
- `package.json` / `src-tauri/Cargo.toml`: no new dependencies.
- `src-tauri/tauri.conf.json`: no file associations (non-goal); version bump only at release.
- `README.md`, `CHANGELOG.md` (`[Unreleased]`), `AGENTS.md` component table (new row: Themes | `src/themes.ts`, `src/themeDialog.ts`, `src-tauri/src/fs_cmds.rs` | theme definitions, application, dialogs, theme file I/O).

## Versioning

Canonical source `src-tauri/tauri.conf.json` → `version`; this is a user-visible feature → **minor bump 0.14.0 → 0.15.0** at close-out (sync `package.json`, `src-tauri/Cargo.toml`), per the AGENTS.md versioning policy.

## Success criteria

1. `npm test` and `cd src-tauri && cargo test` pass.
2. Zero non-derived hardcoded colors remain in `styles.css` (grep leaves only `:root` fallback, shadows, `.typst-page` paper, and `color-scheme` rules).
3. Manual checklist above passes.
4. Every applicable catalog row updated in the same change.
