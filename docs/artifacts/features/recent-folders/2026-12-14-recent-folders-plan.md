# Recent Folders - Implementation Plan

- **Spec:** `docs/artifacts/features/recent-folders/2026-12-14-recent-folders-design.md`
- **Branch:** `feat/recent-folders`, cut from the default branch (Conventional Branch 1.1.0)
- **Verification:** `npx vitest run` (frontend), `npx tsc --noEmit` (typecheck), `cd src-tauri && cargo test` (Rust - unchanged, regression only). Project canonical: `npm test` (if it launches watch mode, use `npx vitest run`).
- **Conventions:** Conventional Commits 1.0.0 (repo hook enforces; activate with `git config core.hooksPath .githooks` if not set). Vanilla TypeScript + native DOM; no React. Labels hardcoded English. Menu is the Tauri JS-API native menu (`@tauri-apps/api` 2.11.1).
- **Do NOT touch:** `src-tauri/` code (no new command, no capability, no dependency - the Task 5 version-field bump is the only exception), and `src/fileio.ts` (reuses existing `listDir`).

## File structure

| File | Responsibility |
|---|---|
| `src/recents.ts` (new) | MRU recent-folders list + localStorage persistence |
| `src/__tests__/recents.test.ts` (new) | parse/round-trip/dedupe/cap/remove tests |
| `src/statusbar.ts` | + `#sb-msg` slot in the `initStatusBar` template, + `flashStatus` |
| `src/__tests__/statusbar.test.ts` (new or extend) | `flashStatus` tests |
| `src/styles.css` | + `#sb-msg` styling |
| `src/menu.ts` | Recent Folders submenu, `MenuHandles.recentsMenu`, `syncRecentFolders` |
| `src/main.ts` | `applyWorkspaceRoot` refactor, recording, switching, startup fill |
| `README.md`, `CHANGELOG.md`, `AGENTS.md` | documentation |
| `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml` (version fields only) | bump to 0.12.0 |

Tauri menu API facts (verified against `node_modules/@tauri-apps/api/menu/`, v2.11.1): `Submenu` has `append(item)`, `remove(item)`, `items(): Promise<Item[]>`; `MenuItemOptions` = `{ id?, text, enabled?, accelerator?, action?: (id: string) => void }`; actions are baked at construction (no `setAction`); no hide/show and no removeAll exist. Menu items without `id` get a generated one. These facts are why `syncRecentFolders` rebuilds the submenu's items instead of mutating them.

---

### Task 1: Recent-folders storage module

**Files:**
- Create: `src/recents.ts`
- Test: `src/__tests__/recents.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: nothing (standalone; follows `src/workspace.ts` / `src/settings.ts` localStorage discipline).
- Produces (used by Task 4):
  - `RECENT_FOLDERS_LIMIT: number` (= 10), exported from `src/recents.ts`
  - `parseRecentFolders(raw: string | null): string[] | null`
  - `loadRecentFolders(): string[]` (invalid/absent → `[]`)
  - `recordRecentFolder(dir: string): string[]` (dedupe, move to front, cap, persist best-effort, returns new list)
  - `removeRecentFolder(dir: string): string[]`
  - localStorage key `klad-recent-folders`, stored shape `{ "folders": string[] }`

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/recents.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  RECENT_FOLDERS_LIMIT,
  parseRecentFolders,
  loadRecentFolders,
  recordRecentFolder,
  removeRecentFolder,
} from "../recents";

beforeEach(() => {
  localStorage.clear();
});

describe("parseRecentFolders", () => {
  it("accepts {folders: string[]}", () => {
    expect(parseRecentFolders(JSON.stringify({ folders: ["/a", "/b"] }))).toEqual(["/a", "/b"]);
  });
  it("accepts an empty folders array", () => {
    expect(parseRecentFolders(JSON.stringify({ folders: [] }))).toEqual([]);
  });
  it("rejects null, junk, partial, and non-string entries", () => {
    expect(parseRecentFolders(null)).toBeNull();
    expect(parseRecentFolders("{")).toBeNull();
    expect(parseRecentFolders(JSON.stringify({}))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: "nope" }))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: ["/a", 42] }))).toBeNull();
    expect(parseRecentFolders(JSON.stringify({ folders: [""] }))).toBeNull();
  });
  it("caps oversized stored lists at the limit", () => {
    const many = Array.from({ length: RECENT_FOLDERS_LIMIT + 5 }, (_, i) => `/d${i}`);
    expect(parseRecentFolders(JSON.stringify({ folders: many }))).toEqual(
      many.slice(0, RECENT_FOLDERS_LIMIT),
    );
  });
});

describe("localStorage round-trip", () => {
  it("missing key loads as []", () => {
    expect(loadRecentFolders()).toEqual([]);
  });
  it("record then load round-trips", () => {
    recordRecentFolder("/w");
    expect(loadRecentFolders()).toEqual(["/w"]);
  });
  it("record returns the updated list", () => {
    expect(recordRecentFolder("/x")).toEqual(["/x"]);
  });
});

describe("recordRecentFolder", () => {
  it("prepends and dedupes (moves an existing entry to front)", () => {
    recordRecentFolder("/a");
    recordRecentFolder("/b");
    recordRecentFolder("/a");
    expect(loadRecentFolders()).toEqual(["/a", "/b"]);
  });
  it("caps the list at the limit, dropping the oldest", () => {
    for (let i = 0; i < RECENT_FOLDERS_LIMIT + 2; i++) recordRecentFolder(`/d${i}`);
    const expected = Array.from(
      { length: RECENT_FOLDERS_LIMIT },
      (_, i) => `/d${RECENT_FOLDERS_LIMIT + 1 - i}`,
    );
    expect(loadRecentFolders()).toEqual(expected);
  });
});

describe("removeRecentFolder", () => {
  it("removes a matching entry", () => {
    recordRecentFolder("/a");
    recordRecentFolder("/b");
    removeRecentFolder("/a");
    expect(loadRecentFolders()).toEqual(["/b"]);
  });
  it("is a no-op for an absent entry", () => {
    recordRecentFolder("/a");
    removeRecentFolder("/zzz");
    expect(loadRecentFolders()).toEqual(["/a"]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/__tests__/recents.test.ts`
Expected: FAIL - cannot resolve import `../recents` (module does not exist).

- [ ] **Step 3: Write the implementation**

Create `src/recents.ts`:

```ts
// Recent workspace folders (MRU list), persisted in localStorage.
// Follows the per-module storage discipline of workspace.ts / settings.ts:
// shape-checked parse, best-effort persistence, never throws.

const KEY = "klad-recent-folders";

export const RECENT_FOLDERS_LIMIT = 10;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

/** Parse a stored payload; null when invalid. Caps the list at the limit. */
export function parseRecentFolders(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const folders = (parsed as { folders?: unknown }).folders;
    if (!Array.isArray(folders) || !folders.every(isNonEmptyString)) return null;
    return folders.slice(0, RECENT_FOLDERS_LIMIT);
  } catch {
    return null;
  }
}

function persist(folders: string[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(KEY, JSON.stringify({ folders }));
  } catch {
    // best-effort: storage unavailable or full
  }
}

export function loadRecentFolders(): string[] {
  try {
    const raw =
      typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    return parseRecentFolders(raw) ?? [];
  } catch {
    return [];
  }
}

/** Dedupe, move to front, cap, persist best-effort; returns the new list. */
export function recordRecentFolder(dir: string): string[] {
  const folders = loadRecentFolders().filter((f) => f !== dir);
  folders.unshift(dir);
  const capped = folders.slice(0, RECENT_FOLDERS_LIMIT);
  persist(capped);
  return capped;
}

/** Remove an exact match if present; returns the new list. */
export function removeRecentFolder(dir: string): string[] {
  const folders = loadRecentFolders().filter((f) => f !== dir);
  persist(folders);
  return folders;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/recents.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add src/recents.ts src/__tests__/recents.test.ts
git commit -m "feat(recents): add recent-folders storage module"
```

---

### Task 2: Transient status-bar message

**Files:**
- Modify: `src/statusbar.ts` (`initStatusBar` innerHTML template ~line 12-24; append `flashStatus`)
- Modify: `src/styles.css` (style `#sb-msg`)
- Test: `src/__tests__/statusbar.test.ts` (create if absent, else extend)

**Depends:** none

**Interfaces:**
- Consumes: nothing new (existing `#statusbar` DOM and `initStatusBar`).
- Produces (used by Task 4): `flashStatus(message: string): void` exported from `src/statusbar.ts`; DOM slot `#sb-msg` created by `initStatusBar()` as the first child of `#statusbar`.

**Important:** `index.html` is NOT touched - its `<div id="statusbar"></div>` is empty, and `initStatusBar()` builds all children via `bar.innerHTML`, which would wipe any hand-added markup at startup.

- [ ] **Step 1: Add the slot to the initStatusBar template**

In `src/statusbar.ts`, `initStatusBar()` builds the statusbar children with a `bar.innerHTML = ...` assignment (~line 12-24) containing the `sb-pos`, `sb-encoding`, `sb-eol`, `sb-zoom` spans. Add `<span id="sb-msg"></span>` as the **first element** of that template, before the existing spans. Keep every existing span and its wiring byte-identical.

- [ ] **Step 2: Style it**

In `src/styles.css`, near the existing `#statusbar` rules (around line 88), add:

```css
#sb-msg {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.7;
}
```

Match the surrounding selector conventions (keep it after the `#statusbar` block; reuse its font/color inheritance).

- [ ] **Step 3: Write the failing tests**

Create `src/__tests__/statusbar.test.ts` (if a statusbar test file already exists, append the `describe` block and merge imports). The test DOM is built by calling `initStatusBar()` so the real template path is covered - do not hand-inject the slot (if the callback parameter names differ, match the actual `initStatusBar` signature in `src/statusbar.ts`):

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { initStatusBar, flashStatus } from "../statusbar";

beforeEach(() => {
  document.body.innerHTML = '<div id="statusbar"></div>';
  initStatusBar({ onEncodingChange() {}, onEolChange() {} });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("flashStatus", () => {
  it("sets the message text in #sb-msg", () => {
    flashStatus("Folder no longer exists: /gone");
    expect(document.getElementById("sb-msg")?.textContent).toBe(
      "Folder no longer exists: /gone",
    );
  });
  it("clears the message after 4 seconds", () => {
    flashStatus("note");
    vi.advanceTimersByTime(4000);
    expect(document.getElementById("sb-msg")?.textContent).toBe("");
  });
  it("resets the timer on a repeat call", () => {
    flashStatus("first");
    vi.advanceTimersByTime(3000);
    flashStatus("second");
    vi.advanceTimersByTime(3000); // 6s total, only 3s since the last call
    expect(document.getElementById("sb-msg")?.textContent).toBe("second");
    vi.advanceTimersByTime(1000);
    expect(document.getElementById("sb-msg")?.textContent).toBe("");
  });
  it("is a no-op when the slot is missing", () => {
    document.body.innerHTML = "";
    expect(() => flashStatus("x")).not.toThrow();
  });
});
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `npx vitest run src/__tests__/statusbar.test.ts`
Expected: FAIL - `flashStatus` is not exported from `../statusbar`.

- [ ] **Step 5: Implement flashStatus**

Append to `src/statusbar.ts` (match the file's existing import style and export grouping):

```ts
let flashTimer: ReturnType<typeof setTimeout> | undefined;

/** Show a transient message in #sb-msg; auto-clears after 4 s. */
export function flashStatus(message: string): void {
  const el = document.getElementById("sb-msg");
  if (!el) return;
  el.textContent = message;
  if (flashTimer !== undefined) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    el.textContent = "";
    flashTimer = undefined;
  }, 4000);
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/statusbar.test.ts`
Expected: PASS (all tests, including any pre-existing ones in the file).

- [ ] **Step 7: Commit**

```bash
git add src/statusbar.ts src/__tests__/statusbar.test.ts src/styles.css
git commit -m "feat(statusbar): add transient flashStatus message"
```

---

### Task 3: Recent Folders submenu in the File menu

**Files:**
- Modify: `src/menu.ts` (File submenu ~line 46-61, `MenuHandles` interface ~line 35-39, return object, new export `syncRecentFolders`)

**Depends:** none

**Interfaces:**
- Consumes: nothing new (`Submenu`, `MenuItem` already imported in `src/menu.ts`).
- Produces (used by Task 4):
  - `syncRecentFolders(sub: Submenu, folders: string[], onPick: (dir: string) => void): Promise<void>` exported from `src/menu.ts`
  - `MenuHandles` gains `recentsMenu: Submenu` (returned by `setupMenu`)
  - A "Recent Folders" submenu in the File menu, positioned after the `closeFolder` item

- [ ] **Step 1: Create the submenu and add it to the File menu**

In `src/menu.ts`, the File submenu is built around lines 46-61. Create the submenu handle before the `Submenu.new` call for File and pass it in the items array between `closeFolder` and `save`:

```ts
const recentsMenu = await Submenu.new({ text: "Recent Folders", items: [] });
const fileMenu = await Submenu.new({
  text: "File",
  items: [
    await MenuItem.new({ id: "new", text: "New", accelerator: "CmdOrCtrl+N", action: actions.newFile }),
    await MenuItem.new({ id: "open", text: "Open…", accelerator: "CmdOrCtrl+O", action: actions.openFile }),
    await MenuItem.new({ id: "openFolder", text: "Open Folder…", accelerator: "CmdOrCtrl+Shift+O", action: actions.onOpenFolder }),
    await MenuItem.new({ id: "closeFolder", text: "Close Folder", action: actions.onCloseFolder }),
    recentsMenu,
    await MenuItem.new({ id: "save", text: "Save", accelerator: "CmdOrCtrl+S", action: actions.saveFile }),
    // ... remaining items unchanged (saveAs, separator, print, separator, closeTab, exit)
  ],
});
```

Only the `recentsMenu` const and its array entry are new; keep every existing item byte-identical.

- [ ] **Step 2: Extend MenuHandles and the return value**

```ts
export interface MenuHandles {
  wrapItem: CheckMenuItem;
  previewItem: CheckMenuItem;
  sidebarItem: CheckMenuItem;
  recentsMenu: Submenu;
}
```

Add `recentsMenu` to the object `setupMenu` returns (alongside `wrapItem`, `previewItem`, `sidebarItem`).

- [ ] **Step 3: Add syncRecentFolders**

Add to `src/menu.ts` (menu actions are baked at item construction in Tauri 2.11.1, and there is no removeAll/hide, so the sync rebuilds the submenu's items wholesale):

```ts
/**
 * Rebuild the items of a Recent Folders submenu from `folders`.
 * Empty list shows a single disabled placeholder. Item actions call
 * onPick(dir); they are baked at construction, hence the full rebuild.
 */
export async function syncRecentFolders(
  sub: Submenu,
  folders: string[],
  onPick: (dir: string) => void,
): Promise<void> {
  for (const item of await sub.items()) {
    await sub.remove(item);
  }
  if (folders.length === 0) {
    await sub.append(await MenuItem.new({ text: "No recent folders", enabled: false }));
    return;
  }
  for (const dir of folders) {
    await sub.append(await MenuItem.new({ text: dir, action: () => onPick(dir) }));
  }
}
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: exit 0, no output. (If the project has no usable tsconfig for this, fall back to `npm run build`.)

- [ ] **Step 5: Run the existing suite (no regressions)**

Run: `npx vitest run`
Expected: PASS (menu wiring is untested by design - no `menu.ts` test precedent, Tauri APIs are not mocked in this repo).

- [ ] **Step 6: Commit**

```bash
git add src/menu.ts
git commit -m "feat(menu): add Recent Folders submenu with syncRecentFolders"
```

---

### Task 4: Wire recording, switching, and startup fill

**Files:**
- Modify: `src/main.ts` (imports; `openFolder` ~line 91-103; menu setup ~line 492-494)

**Depends:** Task 1, Task 2, Task 3

**Interfaces:**
- Consumes:
  - From Task 1 (`src/recents.ts`): `loadRecentFolders(): string[]`, `recordRecentFolder(dir: string): string[]`, `removeRecentFolder(dir: string): string[]`
  - From Task 2 (`src/statusbar.ts`): `flashStatus(message: string): void`
  - From Task 3 (`src/menu.ts`): `syncRecentFolders(sub, folders, onPick): Promise<void>`, `MenuHandles.recentsMenu: Submenu`
- Produces: runtime behavior - Open Folder… records; picking a recent folder switches or prunes; menu filled at startup.

- [ ] **Step 1: Extend imports**

Extend the existing imports in `src/main.ts` (from `./menu`, `./statusbar`) and add a new one from `./recents`:

```ts
import { loadRecentFolders, recordRecentFolder, removeRecentFolder } from "./recents";
```

Add `syncRecentFolders` to the existing `./menu` import and `flashStatus` to the existing `./statusbar` import (if no `./statusbar` import exists yet, add the named import line). `listDir` is already imported in `src/main.ts` (used by the startup restore) - do not add a duplicate.

- [ ] **Step 2: Refactor openFolder and add the new functions**

Replace `openFolder()` (main.ts ~91-103) with the following four functions (the body of `applyWorkspaceRoot` is exactly the old openFolder body after the dialog guard):

```ts
async function applyWorkspaceRoot(dir: string): Promise<void> {
  workspaceRoot = dir;
  saveWorkspace(dir);
  document.getElementById("sidebar")?.removeAttribute("hidden");
  menuHandles?.sidebarItem.setChecked(true);
  const s = getUiLayout();
  s.sidebarHidden = false;
  applyUiLayout(s);
  await renderTreeRoot(dir);
  refreshTypstProvider();
}

async function openFolder(): Promise<void> {
  const dir = await openDialog({ directory: true, multiple: false });
  if (typeof dir !== "string") return;
  await applyWorkspaceRoot(dir);
  await syncRecents(recordRecentFolder(dir));
}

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

async function syncRecents(folders: string[]): Promise<void> {
  if (!menuHandles) return;
  await syncRecentFolders(menuHandles.recentsMenu, folders, (dir) =>
    void switchToRecentFolder(dir),
  );
}
```

`closeFolder()` and the startup restore block (main.ts ~616-626) stay unchanged: closing a folder does not remove it from recents, and boot restore does not record.

- [ ] **Step 3: Fill the submenu at startup**

Right after the existing `menuHandles = await setupMenu(...)` call (main.ts ~492-494, top-level module code), add:

```ts
await syncRecents(loadRecentFolders());
```

`syncRecents` and `loadRecentFolders` are module-scope declarations; the call runs once after the menu exists, before the init IIFE's workspace restore.

- [ ] **Step 4: Typecheck and run the suite**

Run: `npx tsc --noEmit`
Expected: exit 0, no output.
Run: `npx vitest run`
Expected: PASS (full suite; no frontend test touches main.ts).

- [ ] **Step 5: Commit**

```bash
git add src/main.ts
git commit -m "feat(workspace): record and switch recent folders from the File menu"
```

---

### Task 5: Documentation and final verification

**Files:**
- Modify: `README.md`
- Modify: `CHANGELOG.md`
- Modify: `AGENTS.md` (component table, Workspace row)
- Modify: `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml` (version fields only → 0.12.0)

**Depends:** Task 4

**Interfaces:**
- Consumes: the shipped behavior from Task 4 (for accurate wording).
- Produces: documentation; nothing downstream.

- [ ] **Step 1: README**

In `README.md`, wherever the File menu / workspace / folder features are described (features list or menu overview), add a bullet:

```markdown
- **Recent Folders** - the File menu lists your 10 most recently opened workspace folders; picking one switches the workspace instantly. Folders that no longer exist are pruned from the list with a note in the status bar.
```

- [ ] **Step 2: CHANGELOG**

Under `CHANGELOG.md` → `## [Unreleased]` → `### Added` (create the section if missing; Keep a Changelog 1.1.0):

```markdown
- File menu: "Recent Folders" submenu with the 10 most recently opened workspace folders; picking an entry switches the workspace, and missing folders are pruned with a status-bar note.
```

- [ ] **Step 3: AGENTS.md component table**

Change the Workspace row:

```markdown
| Workspace | `src/workspace.ts`, `src/recents.ts`, `src/tree.ts` | Folder root state, recent folders, sidebar file tree |
```

- [ ] **Step 4: Bump the version**

New user-visible feature → minor bump (per the spec's Versioning section). Set `version` to `0.12.0` in all three files (canonical source first):

- `src-tauri/tauri.conf.json` → `"version": "0.12.0"`
- `package.json` → `"version": "0.12.0"`
- `src-tauri/Cargo.toml` → `[package]` `version = "0.12.0"`

Sanity-check with `grep -rn "0\.11\.0" package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml` - expect no remaining hits. Do NOT cut a tag and do NOT date-stamp the CHANGELOG `[Unreleased]` section (release cutting is deliberate per AGENTS.md).

- [ ] **Step 5: Final verification**

Run: `npx vitest run`
Expected: PASS (full frontend suite).
Run: `npm test`
Expected: PASS (project canonical command; if it starts a watcher, use `npx vitest run` instead).
Run: `cd src-tauri && cargo test`
Expected: PASS (Rust code untouched - only the `[package].version` field changed; this also verifies the Cargo.toml edit parses and updates the package's version entry in `src-tauri/Cargo.lock`).

- [ ] **Step 6: Commit (two logical changes, two commits)**

```bash
git add README.md CHANGELOG.md AGENTS.md
git commit -m "docs: document recent folders feature"
git add src-tauri/tauri.conf.json package.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore(version): bump to 0.12.0"
```

(Include `src-tauri/Cargo.lock` in the second commit only if Step 5's cargo run produced a diff there - the local package's lock entry follows the Cargo.toml version.)
