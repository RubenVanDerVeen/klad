# Welcome Page - Design

- **Date:** 2026-12-16
- **Status:** approved (user picked all recommended options in brainstorm)
- **Feature folder:** `docs/artifacts/features/welcome-page/`
- **Type:** frontend-only user-visible feature

## Problem

Klad never has an empty editor: launch without a session and closing the last
tab both force-create an empty untitled tab (`src/main.ts:444-449`, `main.ts:688-692`).
The user sees a blank editor with an "Untitled" tab instead of an intentional
starting surface.

## Goal

When no note is selected (fresh start with no saved session, or after the last
tab is closed), show a welcome page in the editor area that greets the user and
offers the natural next actions.

## User-visible behavior

1. **Fresh start, no saved session:** welcome page instead of a blank untitled tab.
   Window title "Klad"; tab bar empty except the `+` button; sidebar and preview hidden.
2. **Last tab closed:** welcome page replaces the auto-created untitled tab
   (the `closeTabById` "Never leave the editor empty" branch goes away).
3. **Folder open while welcome is visible:** the sidebar tree appears next to the
   welcome page; the welcome page stays until a note is opened from the tree
   (or via any open action). No special-casing: opening a folder creates no tabs,
   so the zero-tab state simply persists.
4. **Any action that opens or creates a note** (New Note, Open File, recent folder
   click, tree click, Ctrl+N/O, drag-drop/CLI file open via `openPath`) hides the
   welcome page and shows the tab.
5. **Content of the welcome page:**
   - A greeting: "Welcome to Klad" with muted line "Create or open a note to get started".
   - Quick actions: **New Note** (primary), **Open File**, **Open Folder**.
   - **Recent folders** list, re-rendered from `loadRecentFolders()` on every show:
     one row per folder (basename prominent, full path muted), click runs the
     existing `switchToRecentFolder` flow (lazy validation, prune + `flashStatus`
     on missing folder, behavior identical to the File > Recent Folders submenu).
     Zero folders → a muted "No recent folders" line (menu empty-state precedent,
     `src/menu.ts:165-167`), not a hidden section.
6. **Zero-tab is a legal state:** commands that need an active note (Find/Replace,
   Go to Line, Save, Save As, Close Tab, jump-to-preview Ctrl+J, per-tab theme
   refocus) become guarded no-ops instead of crashes. Preview pane is hidden;
   statusbar shows neutral content.

## Non-goals

- Recent **files** list, explicitly cut by choice `2026-12-14-recent-folders-mru-decision.md`.
- Dynamically disabling menu items while zero tabs are open (Tauri menu actions
  are baked at construction; guarded no-op handlers are the established pattern).
- i18n (labels stay hardcoded English like the rest of `src/menu.ts`).
- Replacing the pristine-untitled-tab when a folder opens on a *tabbed* session.
- A keyboard shortcut to summon the welcome page; Esc behavior; animations.

## Architecture

Follows the existing per-module DOM pattern (`tabbar.ts`, `tree.ts`, `statusbar.ts`).

### New module: `src/welcome.ts`

```
initWelcome(hooks: {
  onNew(): void
  onOpen(): void
  onOpenFolder(): void
  onOpenRecentFolder(dir: string): void
}): void          // wires the static markup's handlers
showWelcome(): void   // unhides #welcome, renders recent folders (editor hides via CSS)
hideWelcome(): void   // hides #welcome (editor reappears via CSS)
```

- Pure frontend module; no IPC, no new Tauri commands, no new dependencies,
  no capability or ACL changes (architecture-layer table: UI module, calls nothing
  below `src/main.ts` hooks).
- Renders into a new `<div id="welcome" hidden>` in `index.html`, a child of
  `#content` next to `#editor`. Shown state: `#welcome` visible and `#editor`
  hidden (both are `flex: 1` children of `#content`, so exactly one occupies the
  editor area; no overlays, no absolute positioning).
- Buttons use the shared control classes `.btn`, `.btn.primary`
  (choice `2026-12-16-styling-rework-shared-control-chrome-decision.md`);
  no one-off button CSS.
- Styling consumes existing theme CSS variables (`--bg`, `--fg`, `--fg-muted`,
  `--accent`, `--panel-bg`, `--border`); re-themes for free via `applyTheme`.
- Recent-folder rows are buttons in a list; focusable for keyboard users.

### Wiring in `src/main.ts`

- `closeTabById`: the `coll.tabs.length === 0` branch no longer creates an
  untitled tab; it enters the welcome state: `showWelcome()`, hide preview pane
  (`setPreviewVisible(false)`), set window title to "Klad", neutral statusbar
  paint, clear the saved session key.
- `restoreSessionOrNew`: no session → welcome state instead of
  `appendAndActivate(createTab("", newDoc()))`. A restored session with zero
  tabs (if one was persisted) also lands on the welcome state.
- `appendAndActivate` (and any path that activates a tab, including `openPath`):
  calls `hideWelcome()` first.
- `activeTab()` (`main.ts:151-155`) currently **throws** when no tab is active.
  It becomes total: returns `Tab | undefined`, and every caller in `main.ts`
  handles `undefined` with an early return (the TypeScript compiler drives the
  sweep; no behavioral change for the tabbed state).
- Session persistence: entering the welcome state **clears the saved session
  key** (same effect as never having had one), so the next launch's
  `loadSession()` returns null and lands on the welcome path. Requirement:
  quit after closing all tabs → relaunch shows welcome. (`parseSession`
  null-normalizes a zero-entry session, so no separate empty-session handling
  is needed.)
- Boot order unchanged: theme applied before first paint; welcome DOM is static
  markup + render, no async work before show.

### Data flow

```
boot ── restoreSessionOrNew ── no session ──> showWelcome() ── reads loadRecentFolders()
closeTabById ── last tab ──> showWelcome()
user action (New/Open/tree/recent) ──> hideWelcome() + appendAndActivate/openPath
recent folder click ──> switchToRecentFolder(dir)  (existing validate/prune/flash flow)
```

## Approaches considered

1. **True zero-tab state + `#welcome` pane (chosen).** Clean state model, honest
   tab bar, folder-open works with zero extra logic. Cost: guard sweep over
   `activeTab()` callers (mechanical, compiler-driven).
2. **Overlay over an auto-created pristine untitled tab.** Smaller `main.ts`
   diff, no guards needed. Rejected: the tab bar shows an "Untitled" tab that
   does not really exist; hiding that tab re-adds complexity the overlay saved.
3. **Welcome on fresh start only; keep last-close auto-create.** Smallest diff.
   Rejected: two different empty behaviors (blank tab after close, welcome at
   start), inconsistent, and the user asked for "no notes selected", which
   includes the post-close state.

## Error handling

- Missing recent folder: handled by the existing `switchToRecentFolder` flow
  (prune + transient status flash); welcome adds no new error path.
- `openPath` failures keep their existing error dialog.
- `loadRecentFolders()` never throws (shape-checked parse, choice 2026-12-14);
  a parse failure yields an empty list → "No recent folders" row.

## Testing

- `npm test` (Vitest): new tests follow the existing `src/__tests__/`
  conventions. Cover: welcome show/hide state transitions, recent-folder list
  rendering (populated + empty), hook wiring (click → hook called), and the
  zero-tab `closeTabById` / `restoreSessionOrNew` outcomes if those paths are
  reachable from existing test harness patterns; otherwise keep `welcome.ts`
  logic thin behind the tested public functions.
- `cd src-tauri && cargo test`: no backend change; run to confirm no breakage.
- Manual smoke: fresh profile → welcome; close last tab → welcome; open folder →
  tree beside welcome; click tree file → tab; New Note from welcome → tab;
  Ctrl+F/Ctrl+J/Ctrl+W/S on welcome → no-ops, no console errors; relaunch after
  closing all tabs → welcome; themes cycle correctly on the welcome page.

## Catalog updates (AGENTS.md "Adding features": all that apply)

- `index.html`: `#welcome` element.
- `src/styles.css`: welcome layout + list rows (shared `.btn` classes; existing vars).
- `README.md`: mention the welcome/empty state.
- `CHANGELOG.md`: `[Unreleased]` entry.
- `AGENTS.md` Components table: `src/welcome.ts` row.
- No changes to: `main.rs` registrations, `fileio.ts`, `tauri.conf.json`,
  capabilities, `package.json`/`Cargo.toml` dependencies.

## Versioning

User-visible feature → **minor bump** `0.16.0 → 0.17.0` on the canonical source
`src-tauri/tauri.conf.json` (sync `package.json`, `src-tauri/Cargo.toml`), landed
in the plan's final task as `chore(version): bump to 0.17.0`; the dated heading,
tag, and release cut stay user-invoked (AGENTS.md Versioning; recent-folders
delivery precedent).
