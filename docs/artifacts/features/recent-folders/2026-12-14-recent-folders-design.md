# Recent Folders - Design

- **Date:** 2026-12-14
- **Status:** approved (design questions answered 2026-12-14: nested submenu, prune + status note on missing folder, 10 entries)
- **Feature folder:** `docs/artifacts/features/recent-folders/`

## Goal

The File menu gains a "Recent Folders" submenu listing the 10 most recently opened workspace folders (most recently used first). Picking an entry switches the workspace to that folder without a file dialog.

## Non-goals

- **Recent files** - deliberately cut in SP1 (see `docs/artifacts/features/klad/2026-07-16-klad-sp1-editor-design.md`); folders only.
- **Path canonicalization** - entries stored verbatim as returned by the open-folder dialog (absolute paths); no normalization command added.
- **Eager validation of entries** - no fs watcher, no startup sweep (aligns with the `2026-09-30-workspace-tree-scope-decision`: lazy, validate on demand). A dead entry is pruned only when explicitly picked.
- **Manual list management UI** - pruning on click is the only removal path; no "clear list" item.
- **i18n** - labels hardcoded English, consistent with the rest of `src/menu.ts`.

## User-visible behavior

1. File menu, after "Close Folder": a "Recent Folders" submenu.
   - Empty: a single disabled item, "No recent folders".
   - Non-empty: one item per folder, text is the full path, most recent first, no accelerators.
2. Opening a folder via File → Open Folder… records it: dedupe, move to front, cap at 10, persist.
3. Picking a recent folder:
   - Folder exists → switches the workspace root with the same effects as Open Folder… (tree re-render, sidebar shown, sidebar menu item checked, Typst provider refreshed). Open tabs and dirty buffers are untouched - identical semantics to Open Folder….
   - Folder missing (moved/deleted) → the entry is pruned from the list, the submenu updates, and a transient status-bar note appears: `Folder no longer exists: <path>`.
   - Folder is already the current workspace root → no-op.
4. The list persists across restarts (localStorage). Startup restore of the last workspace is unchanged: `klad-workspace` remains canonical for boot restore; the recents list is history/display only.

## Components

### 1. Storage - `src/recents.ts` (new module)

Mirrors the per-module localStorage discipline of `src/workspace.ts` / `src/settings.ts`.

- Key: `klad-recent-folders`. Stored shape: `{ "folders": string[] }` (wrapped object for consistency with sibling modules).
- `RECENT_FOLDERS_LIMIT = 10` (exported).
- `parseRecentFolders(raw: string | null): string[] | null` - shape-checked parse (JSON object; `folders` an array of non-empty strings; cap applied on parse), exported for tests, mirroring the `parseWorkspace` precedent in `src/workspace.ts`; null when invalid.
- `loadRecentFolders(): string[]` - parse + read; null, corrupt, partial, or absent input → `[]`. Best-effort try/catch, never throws.
- `recordRecentFolder(dir: string): string[]` - exact-match dedupe, move to front, cap at `RECENT_FOLDERS_LIMIT`, persist best-effort, return the new list.
- `removeRecentFolder(dir: string): string[]` - remove exact match if present, persist best-effort, return the new list.

### 2. Transient status message - `src/statusbar.ts` (extend)

The statusbar today has no message channel (only persistent `sb-pos`/`sb-encoding`/`sb-eol`/`sb-zoom` slots). The `#statusbar` div in `index.html` is empty - `initStatusBar()` builds all children via its `innerHTML` template in `src/statusbar.ts`, so the new slot is added there, not in `index.html`.

- New first slot `#sb-msg` in the `initStatusBar()` innerHTML template, styled in `src/styles.css` (subtle/faded text, `text-overflow: ellipsis`, flex-shrink).
- New export `flashStatus(message: string): void` - sets the slot's text, auto-clears after 4 s; a repeat call resets the timer. Guarded no-op when the slot is missing, matching the existing statusbar setter style.

### 3. Menu - `src/menu.ts` (extend)

- File submenu: insert `Submenu.new({ text: "Recent Folders", items: [] })` immediately after the `closeFolder` item (currently `menu.ts:52`), before `save`.
- `MenuHandles` (menu.ts:35-39) gains `recentsMenu: Submenu`.
- New export:
  ```ts
  export async function syncRecentFolders(
    sub: Submenu,
    folders: string[],
    onPick: (dir: string) => void,
  ): Promise<void>
  ```
  Behavior: remove every current item (`for (const it of await sub.items()) await sub.remove(it);`), then:
  - `folders.length === 0` → append one `MenuItem.new({ text: "No recent folders", enabled: false })`.
  - else → append one `MenuItem.new({ text: dir, action: () => onPick(dir) })` per folder (no `id` - the Rust side generates one; no accelerators).
- Rationale (verified against installed `@tauri-apps/api` 2.11.1 types in `node_modules/@tauri-apps/api/menu/`): actions are baked at item construction (no `setAction`), and there is no hide/show or removeAll - so a full rebuild of the submenu's ≤ 11 items per sync is the intended mutation style. The app menu itself is still built exactly once; only this submenu is mutated. No second `setAsAppMenu` call (avoids the rid leak of abandoning the old `Menu` resource and the need to re-sync `CheckMenuItem` states).

### 4. Wiring - `src/main.ts` (extend)

- Extract `applyWorkspaceRoot(dir: string): Promise<void>` from the body of `openFolder()` (main.ts:94-102: set `workspaceRoot`, `saveWorkspace`, show sidebar, `sidebarItem.setChecked(true)`, `applyUiLayout`, `renderTreeRoot`, `refreshTypstProvider`).
- `openFolder()` becomes: dialog → `await applyWorkspaceRoot(dir)` → `await syncRecents(recordRecentFolder(dir))`.
- New `switchToRecentFolder(dir: string): Promise<void>`:
  ```ts
  async function switchToRecentFolder(dir: string): Promise<void> {
    try {
      await listDir(dir); // still exists?
    } catch {
      await syncRecents(removeRecentFolder(dir));
      flashStatus(`Folder no longer exists: ${dir}`);
      return;
    }
    if (dir === workspaceRoot) return;
    await applyWorkspaceRoot(dir);
    await syncRecents(recordRecentFolder(dir));
  }
  ```
- Local helper: `async function syncRecents(folders: string[]): Promise<void>` - no-op without `menuHandles`, else `syncRecentFolders(menuHandles.recentsMenu, folders, switchToRecentFolder)`. Menu actions fire-and-forget the async pick (existing style: `onOpenFolder: () => void openFolder()`).
- After `menuHandles = await setupMenu(...)` (main.ts:492-494): initial fill via `await syncRecents(loadRecentFolders())`.
- `closeFolder()` and the startup restore block (main.ts:616-626) are unchanged: closing a folder does not remove it from recents, and boot restore does not record.

## Approaches considered

1. **Live submenu mutation (chosen).** Minimal churn; the menu is still built once; only the Recent Folders submenu's items are rebuilt on change. No stale-handle risk (the only retained handle is the `Submenu` itself, stable across syncs).
2. **Whole-menu rebuild on change** (`Menu.new` + `setAsAppMenu` again). Works - the API replaces the previous app menu - but leaks a `Menu` resource per rebuild, requires re-syncing the sidebar/preview/wrap check states, and touches every menu concern for a File-menu-only feature.
3. **Fixed 10 placeholder items updated via `setText`/`setEnabled`.** No structural API churn, but Tauri has no hide/show; unused slots would appear as greyed-out entries - an ugly empty state.

Storage alternative considered: extend `klad-workspace` to `{root, recents}` - rejected. It couples history to the boot-critical restore key and forces migration-tolerant parsing there; a separate key mirrors the settings/workspace/session per-module precedent with zero migration risk.

## Error handling

- localStorage unavailable/full → best-effort skip, same discipline as `workspace.ts` (`recordRecentFolder`/`removeRecentFolder` still return the fresh in-memory list).
- Corrupt stored JSON → treated as an empty list.
- Dead folder picked → prune + transient status note (user-selected option). No modal dialog.
- Menu action firing while a sync rebuilds the submenu → a removed item's baked action can still fire once; harmless: `switchToRecentFolder` re-validates via `listDir` and the follow-up `syncRecents` is idempotent.

## Testing

- `src/__tests__/recents.test.ts` (jsdom pragma, mirroring `workspace.test.ts`): parse accepts valid `{folders}`; rejects null/junk/partial/non-string elements → `[]`; localStorage round-trip; `recordRecentFolder` dedupe + move-to-front + cap at 10; `removeRecentFolder` present/absent.
- `src/__tests__/statusbar.test.ts` (create or extend, jsdom): `flashStatus` sets `#sb-msg` text; clears after the timer (vitest fake timers); resets the timer on repeat calls. The test DOM is built by calling `initStatusBar()` so the real template path is covered.
- Menu wiring stays untested (no `menu.ts` test precedent; Tauri APIs are not mocked anywhere in `__tests__/`).
- Verification: `npm test`; `cd src-tauri && cargo test` (Rust untouched - regression run only, per AGENTS.md).

## Catalog impact (AGENTS.md adding-features rule)

**Applicable:**

| Catalog | Change |
|---|---|
| `src/menu.ts` | File submenu entry + `MenuHandles` field + `syncRecentFolders` |
| `src/statusbar.ts`, `src/styles.css` | `#sb-msg` slot (in the `initStatusBar` template) + `flashStatus` |
| `src/main.ts` | wiring (record/switch/prune/startup fill) |
| `src/recents.ts` (new), `src/__tests__/` | storage + tests |
| `README.md` | document the Recent Folders submenu |
| `CHANGELOG.md` | `[Unreleased]` → Added entry |
| `AGENTS.md` component table | Workspace row gains `src/recents.ts` |

**Not applicable (do not touch):** `src-tauri/src/main.rs` (no new command - existence probe reuses `list_dir`), `src/fileio.ts` (no new IPC wrapper), `src-tauri/tauri.conf.json` (no new associations/bundle config), `src-tauri/capabilities/default.json` (no new permissions), `package.json`/`src-tauri/Cargo.toml` (no new dependencies).

## Versioning

Canonical source `src-tauri/tauri.conf.json` → `version`. New user-visible feature → **minor bump 0.11.0 → 0.12.0** in the final plan task, synced to `package.json` and `src-tauri/Cargo.toml`. The changelog entry stays under `[Unreleased]`; no tag, no release (release cutting is deliberate per AGENTS.md).

## Carried constraints from `docs/artifacts/choices/`

- `2026-09-30-workspace-arch-custom-commands-decision.md` - custom commands over tauri-plugin-fs: honored, no fs plugin, no new command needed.
- `2026-09-30-workspace-tree-scope-decision.md` - lazy tree, no watcher: honored, click-time validation only.
- No existing choice entry covers menus, recents, or history; nothing superseded.
