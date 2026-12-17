# Welcome Page - Implementation Plan

- **Date:** 2026-12-16
- **Spec:** `docs/artifacts/features/welcome-page/2026-12-16-welcome-page-design.md`
- **Branch:** `feat/welcome-page` (cut from the default branch; the repo forbids commits without an approved plan: this is that plan)
- **Verification commands:** `npm test`, `npx tsc --noEmit`, `cd src-tauri && cargo test`
- **Expected version bump:** minor, `0.16.0 → 0.17.0` (canonical source `src-tauri/tauri.conf.json`; sync `package.json`, `src-tauri/Cargo.toml`)

## Context for every task

Klad is a Tauri 2 app: vanilla TypeScript frontend in `src/`, no framework. The
DOM lives in `index.html`; modules follow the pattern *static markup in
`index.html`, `initX(hooks)` wires handlers, module-level functions mutate state*
(see `src/statusbar.ts`, `src/tabbar.ts`). Tests live in `src/__tests__/` and
use a first-line `// @vitest-environment jsdom` pragma, seed
`document.body.innerHTML` in `beforeEach`, and import the module directly.

Today the app never has zero tabs: `src/main.ts:444-449` (closeTabById) and
`src/main.ts:688-692` (restoreSessionOrNew) both force-create an untitled tab.
`activeTab()` (`src/main.ts:151-155`) **throws** when no tab is active. This
plan makes zero tabs a legal state guarded by the TypeScript compiler.

DOM/CSS facts this plan relies on (verified against the current tree):

- `#content` is a flex row: `#sidebar`, `#sidebar-handle`, `#editor`, `#preview-handle`, `#preview` (index.html:10-19).
- `#editor { flex: 1 }`; `#preview[hidden] { display: none }`; `#preview-handle:has(+ #preview[hidden]) { display: none }` (styles.css:56-92, 451-452: the `:has(+ …)` sibling idiom is established).
- Shared button classes `.btn`, `.btn.primary` exist (styles.css:712-777). There is no generic `.list-row`; per-surface row classes (`.tree-row`, `.theme-row`) are the precedent, so the welcome list gets its own `welcome-*` classes styled like `.tree-row`.
- `renderTabs([])` leaves only the `+` button (`#new-tab`) in the tab bar, already the wanted zero-tabs rendering.
- `src/session.ts` (key `klad-session`) has `loadSession`/`saveSession`/`toSession`/`parseSession` and **no** clear function. `parseSession` returns null for zero entries, so an empty saved session already restores as "no session".
- `src/recents.ts`: `loadRecentFolders(): string[]` (MRU-first, max 10, key `klad-recent-folders`, wrapped shape `{ "folders": string[] }`); never throws.
- Window title goes through `appWindow.setTitle(windowTitle(meta))` (`refreshTitle`, main.ts:287-289); `windowTitle(newDoc())` is `"Untitled - Klad"`.
- Statusbar API: `setCursor(line, col)`, `setEncoding(label)`, `setEol(eol)`, `flashStatus(msg)`, no paint-all function.

---

### Task 1: Welcome module, markup, styles, tests

**Files:**
- Create: `src/welcome.ts`
- Create: `src/__tests__/welcome.test.ts`
- Modify: `index.html` (insert `#welcome` block after `#editor`, ~line 16)
- Modify: `src/styles.css` (insert welcome block after the `#preview[hidden]` rule, ~line 92)

**Depends:** none

**Interfaces:**
- Consumes: `loadRecentFolders(): string[]` from `src/recents.ts` (existing).
- Produces (Task 2 imports exactly these):
  ```ts
  // src/welcome.ts
  export interface WelcomeHooks {
    onNew(): void;
    onOpen(): void;
    onOpenFolder(): void;
    onOpenRecentFolder(dir: string): void;
  }
  export function initWelcome(cb: WelcomeHooks): void
  export function showWelcome(): void   // unhides #welcome, re-renders recents
  export function hideWelcome(): void   // hides #welcome
  ```
  DOM contract: `index.html` carries `#welcome > .welcome-card` with buttons
  `#welcome-new`, `#welcome-open`, `#welcome-open-folder` and list container
  `#welcome-recents`. Visibility is pure CSS: `#editor:has(+ #welcome:not([hidden])) { display: none }`
  hides the editor whenever the welcome page is shown; `welcome.ts` never
  touches `#editor`.

- [ ] **Step 1: Add the markup to `index.html`**

Insert immediately after `<div id="editor"></div>` (index.html:16), keeping the
existing indentation (6 spaces for children of `#content`):

```html
      <div id="editor"></div>
      <div id="welcome" hidden>
        <div class="welcome-card">
          <h1>Welcome to Klad</h1>
          <p class="welcome-sub">Create or open a note to get started.</p>
          <div class="welcome-actions">
            <button class="btn primary" id="welcome-new" type="button">New Note</button>
            <button class="btn" id="welcome-open" type="button">Open File</button>
            <button class="btn" id="welcome-open-folder" type="button">Open Folder</button>
          </div>
          <h2 class="welcome-recents-title">Recent folders</h2>
          <div id="welcome-recents"></div>
        </div>
      </div>
```

- [ ] **Step 2: Add the styles to `src/styles.css`**

Insert after the `#preview[hidden] { display: none; }` rule (styles.css:92):

```css
/* ---- welcome empty state (no tabs open) ---- */
#welcome {
  flex: 1;
  min-width: 0;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
}
#welcome[hidden] { display: none; }
/* The editor pane yields to the welcome page (same :has(+ …) idiom as
   #preview-handle:has(+ #preview[hidden])). */
#editor:has(+ #welcome:not([hidden])) { display: none; }
.welcome-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 32px 40px;
  max-width: 420px;
}
.welcome-card h1 {
  margin: 0;
  font-size: 22px;
}
.welcome-card h2 {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--fg-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.welcome-sub {
  margin: 0;
  color: var(--fg-muted);
}
.welcome-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.welcome-recent-row {
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--radius-s);
  color: var(--fg);
  font: inherit;
  padding: 4px 8px;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.welcome-recent-row:hover { background: var(--hover-bg); }
.welcome-recent-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.welcome-recent-name { display: block; }
.welcome-recent-path { display: block; color: var(--fg-muted); font-size: 11px; }
.welcome-empty { color: var(--fg-muted); font-style: italic; padding: 4px 8px; }
```

- [ ] **Step 3: Write the failing tests: `src/__tests__/welcome.test.ts`**

Create the file with this exact content:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { initWelcome, showWelcome, hideWelcome } from "../welcome";

// Mirrors the static markup in index.html.
const SKELETON = `
  <div id="welcome" hidden>
    <div class="welcome-card">
      <h1>Welcome to Klad</h1>
      <p class="welcome-sub">Create or open a note to get started.</p>
      <div class="welcome-actions">
        <button class="btn primary" id="welcome-new" type="button">New Note</button>
        <button class="btn" id="welcome-open" type="button">Open File</button>
        <button class="btn" id="welcome-open-folder" type="button">Open Folder</button>
      </div>
      <h2 class="welcome-recents-title">Recent folders</h2>
      <div id="welcome-recents"></div>
    </div>
  </div>
`;

function seedRecents(folders: string[]): void {
  localStorage.setItem("klad-recent-folders", JSON.stringify({ folders }));
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = SKELETON;
});

describe("visibility", () => {
  it("starts hidden", () => {
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(true);
  });
  it("showWelcome unhides the element", () => {
    showWelcome();
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(false);
  });
  it("hideWelcome re-hides the element", () => {
    showWelcome();
    hideWelcome();
    expect(document.getElementById("welcome")?.hasAttribute("hidden")).toBe(true);
  });
  it("is a no-op when the element is missing", () => {
    document.body.innerHTML = "";
    expect(() => {
      showWelcome();
      hideWelcome();
    }).not.toThrow();
  });
});

describe("recent folders list", () => {
  it("renders one row per folder with basename and full path", () => {
    seedRecents(["/home/ruben/notes", "/tmp/scratch"]);
    showWelcome();
    const rows = document.querySelectorAll(".welcome-recent-row");
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector(".welcome-recent-name")?.textContent).toBe("notes");
    expect(rows[0].querySelector(".welcome-recent-path")?.textContent).toBe("/home/ruben/notes");
  });
  it("re-renders on every showWelcome", () => {
    seedRecents(["/a"]);
    showWelcome();
    seedRecents(["/a", "/b"]);
    showWelcome();
    expect(document.querySelectorAll(".welcome-recent-row").length).toBe(2);
  });
  it("shows an empty-state line when there are no folders", () => {
    showWelcome();
    const list = document.getElementById("welcome-recents")!;
    expect(list.querySelector(".welcome-empty")?.textContent).toBe("No recent folders");
    expect(list.querySelectorAll(".welcome-recent-row").length).toBe(0);
  });
});

describe("hooks", () => {
  it("fires onNew / onOpen / onOpenFolder from the action buttons", () => {
    const hooks = {
      onNew: vi.fn(),
      onOpen: vi.fn(),
      onOpenFolder: vi.fn(),
      onOpenRecentFolder: vi.fn(),
    };
    initWelcome(hooks);
    document.getElementById("welcome-new")!.click();
    document.getElementById("welcome-open")!.click();
    document.getElementById("welcome-open-folder")!.click();
    expect(hooks.onNew).toHaveBeenCalledTimes(1);
    expect(hooks.onOpen).toHaveBeenCalledTimes(1);
    expect(hooks.onOpenFolder).toHaveBeenCalledTimes(1);
  });
  it("fires onOpenRecentFolder with the folder path", () => {
    const onOpenRecentFolder = vi.fn();
    initWelcome({
      onNew() {},
      onOpen() {},
      onOpenFolder() {},
      onOpenRecentFolder,
    });
    seedRecents(["/home/ruben/notes"]);
    showWelcome();
    document.querySelector<HTMLButtonElement>(".welcome-recent-row")!.click();
    expect(onOpenRecentFolder).toHaveBeenCalledWith("/home/ruben/notes");
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/welcome.test.ts`
Expected: FAIL, `Cannot find module "../welcome"` (or equivalent resolution error) in every test.

- [ ] **Step 5: Implement `src/welcome.ts`**

Create the file with this exact content:

```ts
import { loadRecentFolders } from "./recents";

export interface WelcomeHooks {
  onNew(): void;
  onOpen(): void;
  onOpenFolder(): void;
  onOpenRecentFolder(dir: string): void;
}

let hooks: WelcomeHooks | undefined;

/** Wire the static #welcome markup (index.html) to main.ts actions. */
export function initWelcome(cb: WelcomeHooks): void {
  hooks = cb;
  document.getElementById("welcome-new")?.addEventListener("click", () => hooks?.onNew());
  document.getElementById("welcome-open")?.addEventListener("click", () => hooks?.onOpen());
  document.getElementById("welcome-open-folder")?.addEventListener("click", () => hooks?.onOpenFolder());
}

/** Unhide the welcome page and re-render the recent-folders list (the MRU may
 *  have changed since the last show). The editor pane hides itself via CSS. */
export function showWelcome(): void {
  renderRecents();
  document.getElementById("welcome")?.removeAttribute("hidden");
}

/** Hide the welcome page; #editor reappears via the
 *  #editor:has(+ #welcome:not([hidden])) CSS rule. */
export function hideWelcome(): void {
  document.getElementById("welcome")?.setAttribute("hidden", "");
}

function renderRecents(): void {
  const list = document.getElementById("welcome-recents");
  if (!list) return;
  list.replaceChildren();
  const folders = loadRecentFolders();
  if (folders.length === 0) {
    const empty = document.createElement("div");
    empty.className = "welcome-empty";
    empty.textContent = "No recent folders";
    list.append(empty);
    return;
  }
  for (const dir of folders) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "welcome-recent-row";
    const name = document.createElement("span");
    name.className = "welcome-recent-name";
    name.textContent = dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;
    const path = document.createElement("span");
    path.className = "welcome-recent-path";
    path.textContent = dir;
    row.append(name, path);
    row.addEventListener("click", () => hooks?.onOpenRecentFolder(dir));
    list.append(row);
  }
}
```

- [ ] **Step 6: Run the tests and the typecheck**

Run: `npx vitest run src/__tests__/welcome.test.ts`
Expected: PASS (all 9 tests).

Run: `npm test`
Expected: PASS (whole suite, no other module is touched by this task).

Run: `npx tsc --noEmit`
Expected: no output, exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/welcome.ts src/__tests__/welcome.test.ts index.html src/styles.css
git commit -m "feat: add welcome page module for the empty state"
```

---

### Task 2: Zero-tab state in main.ts (wiring + compiler-driven guard sweep)

**Files:**
- Modify: `src/main.ts`
- Modify: `src/session.ts` (add `clearSession`)
- Modify: `src/__tests__/session.test.ts` (add clearSession tests)

**Depends:** Task 1

**Interfaces:**
- Consumes: `initWelcome`, `showWelcome`, `hideWelcome` from `src/welcome.ts` (Task 1); `loadRecentFolders` (existing).
- Produces: `clearSession(): void` exported from `src/session.ts` (removes the `klad-session` localStorage key, best-effort, never throws). Internal to main.ts: `enterWelcomeState()`. No other module imports anything new from main.ts.

- [ ] **Step 1: Write the failing session tests**

In `src/__tests__/session.test.ts`: the file currently runs in the default node
environment (its first line is an import, and `vite.config.ts` sets no default
test environment), so first add `// @vitest-environment jsdom` as the new first
line: the new tests touch `localStorage` and would throw `ReferenceError`
without it. Then add `clearSession` to the existing import from `"../session"`
and append this describe block (match the file's existing indentation):

```ts
describe("clearSession", () => {
  it("removes a stored session", () => {
    localStorage.setItem("klad-session", JSON.stringify({ entries: [], activeIndex: 0 }));
    clearSession();
    expect(localStorage.getItem("klad-session")).toBeNull();
  });
  it("is safe when nothing is stored", () => {
    expect(() => clearSession()).not.toThrow();
  });
});
```

If the file does not already clear `localStorage` in its `beforeEach`, seed each
test explicitly as shown (the first test sets the key itself).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/session.test.ts`
Expected: FAIL, `clearSession` is not exported by `../session`.

- [ ] **Step 3: Implement `clearSession` in `src/session.ts`**

Add directly below the existing `saveSession` function:

```ts
/** Remove the stored session (entering the welcome state: zero tabs open). */
export function clearSession(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(KEY);
  } catch {
    // best-effort: storage unavailable
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/__tests__/session.test.ts`
Expected: PASS.

- [ ] **Step 5: Core wiring edits in `src/main.ts`**

Apply these edits (each shows the exact replacement code; match surrounding
indentation):

**5a.** Import the welcome module: add after the tabbar import
(`import { initTabBar, renderTabs, TabView } from "./tabbar";`):

```ts
import { hideWelcome, initWelcome, showWelcome } from "./welcome";
```

**5b.** Extend the session import: replace
`import { loadSession, saveSession, Session, toSession } from "./session";` with:

```ts
import { clearSession, loadSession, saveSession, Session, toSession } from "./session";
```

**5c.** Make `activeTab()` total: replace:

```ts
function activeTab(): RuntimeTab {
  const t = runtime.find((t) => t.id === coll.activeId);
  if (!t) throw new Error("no active tab");
  return t;
}
```

with:

```ts
function activeTab(): RuntimeTab | undefined {
  return runtime.find((t) => t.id === coll.activeId);
}
```

**5d.** Add `enterWelcomeState()`: insert directly above
`function appendAndActivate(tab: RuntimeTab): void {`:

```ts
/** Zero tabs open: show the welcome page and neutralize the per-tab chrome. */
function enterWelcomeState(): void {
  showWelcome();
  setPreviewVisible(false);
  menuHandles?.previewItem.setChecked(false);
  // Reset the statusbar to fresh-boot values; a blank "" label would append a
  // stray <option> to the #sb-encoding dropdown (statusbar appends unknown labels).
  const fresh = newDoc();
  setEncoding(fresh.encoding);
  setEol(fresh.eol);
  setCursor(0, 0);
  clearSession();
  void appWindow.setTitle("Klad");
  paintTabBar();
}
```

**5e.** Leave any tab-activation path: replace the head of `appendAndActivate`:

```ts
function appendAndActivate(tab: RuntimeTab): void {
  runtime.push(tab);
```

with:

```ts
function appendAndActivate(tab: RuntimeTab): void {
  hideWelcome();
  runtime.push(tab);
```

**5f.** Last-tab close enters the welcome state: in `closeTabById`, replace:

```ts
  coll = closeTab(coll, id);
  if (coll.tabs.length === 0) {
    // Never leave the editor empty.
    appendAndActivate(createTab("", newDoc()));
    return;
  }
  // Re-bind meta to whatever is now active.
  const newActive = activeTab();
  meta = newActive.meta;
```

with:

```ts
  coll = closeTab(coll, id);
  if (coll.tabs.length === 0) {
    enterWelcomeState();
    return;
  }
  // Re-bind meta to whatever is now active.
  const newActive = activeTab();
  if (!newActive) return; // unreachable after the zero-tabs branch; defensive
  meta = newActive.meta;
```

**5g.** Fresh start enters the welcome state: in `restoreSessionOrNew`, replace:

```ts
  const session = loadSession();
  if (!session) {
    appendAndActivate(createTab("", newDoc()));
    return;
  }
```

with:

```ts
  const session = loadSession();
  if (!session) {
    enterWelcomeState();
    return;
  }
```

**5h.** Wire the welcome hooks: immediately after the existing
`initStatusBar({ ... })` call (main.ts:186-199), add:

```ts
initWelcome({
  onNew: () => void doNew(),
  onOpen: () => void doOpen(),
  onOpenFolder: () => void openFolder(),
  onOpenRecentFolder: (dir) => void switchToRecentFolder(dir),
});
```

(Function declarations are hoisted, so the forward references are fine.)

- [ ] **Step 6: Run the typecheck to enumerate the guard sweep**

Run: `npx tsc --noEmit`
Expected: 14 errors, every one of the form "Object is possibly
'undefined'" at an `activeTab()` call site in `src/main.ts` (main.ts:224, 315,
317, 340, 364, 452, 498, 516, 544, 545, 546, 559, 570, 590, in
`openFontDialog`, `applyPreviewMode`, `jumpToCodeTarget`, `jumpToPreviewFromCursor`,
`closeTabById`, `doSave`, `doSaveAs`, the menu actions for find/replace/goToLine,
`togglePreview`, `onThemeChanged`, `managePackages`).
If any error is NOT an `activeTab()` call site, stop and re-read your edits:
something else broke.

- [ ] **Step 7: Apply the guards (the sweep)**

**7a.** `openFontDialog` OK button (main.ts:224): replace
`    activeTab().view.focus();` with:

```ts
    activeTab()?.view.focus();
```

**7b.** `applyPreviewMode` (main.ts:308-319): replace the whole function with:

```ts
function applyPreviewMode(): void {
  const t = activeTab();
  if (!t) return; // no active tab (welcome state): nothing to preview
  const kind: "md" | "typ" | "csv" | null = isMarkdown(meta) ? "md" : isTypst(meta) ? "typ" : isCsv(meta) ? "csv" : null;
  setPreviewVisible(kind !== null);
  // setPreviewKind must run before renderPreviewNow so the sync 'md' branch
  // dispatches correctly. For 'typ' the kind is read inside the async branch.
  setPreviewKind(kind ?? "md");
  setPreviewBaseDir(meta.path ? dirName(meta.path) : null);
  setLanguage(t.view, kind ?? "none");
  refreshTypstProvider();
  if (kind) renderPreviewNow(getText(t.view));
  void menuHandles?.previewItem.setChecked(kind !== null);
}
```

**7c.** `jumpToCodeTarget` (main.ts:337-358): replace the function head:

```ts
function jumpToCodeTarget(t: JumpTarget): void {
  if (t.file === null) {
    placeCursorAtByte(activeTab().view, t.byte);
    return;
  }
```

with:

```ts
function jumpToCodeTarget(t: JumpTarget): void {
  const active = activeTab();
  if (!active) return; // preview clicks cannot happen without a tab; defensive
  if (t.file === null) {
    placeCursorAtByte(active.view, t.byte);
    return;
  }
```

**7d.** `jumpToPreviewFromCursor` (main.ts:360-366): replace the line
`  const view = activeTab().view;` with:

```ts
  const view = activeTab()?.view;
  if (!view) return;
```

**7e.** `doSave` (main.ts:496): replace:

```ts
async function doSave(): Promise<void> {
  const t = activeTab();
  if (!t.meta.path) {
```

with:

```ts
async function doSave(): Promise<void> {
  const t = activeTab();
  if (!t) return; // no note open (welcome state)
  if (!t.meta.path) {
```

**7f.** `doSaveAs` (main.ts:513): replace:

```ts
async function doSaveAs(): Promise<void> {
  const t = activeTab();
  const path = await saveDialog({
```

with:

```ts
async function doSaveAs(): Promise<void> {
  const t = activeTab();
  if (!t) return; // no note open (welcome state)
  const path = await saveDialog({
```

**7g.** Menu actions find/replace/goToLine (main.ts:544-546): replace:

```ts
      find: () => openSearchPanel(activeTab().view),
      replace: () => openSearchPanel(activeTab().view),
      goToLine: () => gotoLine(activeTab().view),
```

with:

```ts
      find: () => {
        const t = activeTab();
        if (t) openSearchPanel(t.view);
      },
      replace: () => {
        const t = activeTab();
        if (t) openSearchPanel(t.view);
      },
      goToLine: () => {
        const t = activeTab();
        if (t) gotoLine(t.view);
      },
```

**7h.** Menu action `togglePreview` (main.ts:559): replace:

```ts
      togglePreview: (on) => {
        setPreviewVisible(on);
        if (on) renderPreviewNow(getText(activeTab().view));
      },
```

with:

```ts
      togglePreview: (on) => {
        const t = activeTab();
        if (!t) {
          // No note open: there is nothing to preview. Keep the pane hidden
          // and revert the checkmark the menu already flipped.
          void menuHandles?.previewItem.setChecked(false);
          return;
        }
        setPreviewVisible(on);
        if (on) renderPreviewNow(getText(t.view));
      },
```

**7i.** `chooseTheme` / `onThemeChanged` (main.ts:570): replace
`          onThemeChanged: () => activeTab().view.focus(),` with:

```ts
          onThemeChanged: () => activeTab()?.view.focus(),
```

**7j.** `managePackages` (main.ts:590): replace:

```ts
          onPackagesChanged: () => {
            if (isPreviewVisible()) renderPreviewNow(getText(activeTab().view));
          },
```

with:

```ts
          onPackagesChanged: () => {
            const t = activeTab();
            if (isPreviewVisible() && t) renderPreviewNow(getText(t.view));
          },
```

No other guards are needed: the Ctrl+W keydown and the menu `closeTab` action
already null-check `coll.activeId`; `setWrap` iterates `runtime` (empty =
no-op); `nextTab`/`prevTab` are total on an empty collection.

- [ ] **Step 8: Verify**

Run: `npx tsc --noEmit`
Expected: no output, exit 0 (the sweep is complete: this is the gate for Step 7).

Run: `npm test`
Expected: PASS (all suites; main.ts is not unit-tested, its correctness gate
is the typecheck plus the behavior smoke list in the final report).

Run: `cd src-tauri && cargo test`
Expected: PASS (no backend change; confirms nothing broke).

- [ ] **Step 9: Commit**

```bash
git add src/main.ts src/session.ts src/__tests__/session.test.ts
git commit -m "feat: show welcome page when no tabs are open"
```

---

### Task 3: Docs, catalogs, version bump

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `README.md`
- Modify: `AGENTS.md` (Components table)
- Modify: `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml` (version 0.16.0 → 0.17.0)
- Modify (only if `cargo` rewrites it): `src-tauri/Cargo.lock`

**Depends:** Task 2

**Interfaces:**
- Consumes: the shipped behavior from Tasks 1-2 (docs describe it).
- Produces: none (final task).

- [ ] **Step 1: CHANGELOG entry**

In `CHANGELOG.md`, under `[Unreleased]` → `### Added` (create the section if
this release has none yet), add:

```markdown
- Welcome page when no note is open: quick actions (New Note, Open File, Open
  Folder) and a recent-folders list, shown on a fresh start and after closing
  the last tab. The last-tab close no longer auto-creates an untitled note.
```

- [ ] **Step 2: README entry**

In `README.md`'s feature/overview list (wherever the app's existing feature
bullets live), add this bullet:

```markdown
- Welcome page with quick actions and recent folders when no note is open
```

- [ ] **Step 3: AGENTS.md Components table**

In the Components table, add this row directly below the `| Workspace |` row:

```markdown
| Welcome page | `src/welcome.ts` | Empty-state welcome screen shown when no tabs are open |
```

- [ ] **Step 4: Commit the docs**

```bash
git add CHANGELOG.md README.md AGENTS.md
git commit -m "docs: describe the welcome empty state"
```

- [ ] **Step 5: Version bump 0.16.0 → 0.17.0**

In all three files, change the existing `0.16.0` to `0.17.0` (exact spots):
- `src-tauri/tauri.conf.json`: `"version": "0.16.0"`
- `package.json`: `"version": "0.16.0"`
- `src-tauri/Cargo.toml`: `version = "0.16.0"` under `[package]`

- [ ] **Step 6: Verify the bump**

Run:
```bash
grep -n '0\.17\.0' package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml
```
Expected: one version line in each of the three files, none still reading `0.16.0`.

Run: `npm test`
Expected: PASS.

Run: `cd src-tauri && cargo test`
Expected: PASS (this also rewrites `src-tauri/Cargo.lock` with the new version
if the lockfile's klad entry needs it).

- [ ] **Step 7: Commit the bump**

```bash
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml
git add src-tauri/Cargo.lock 2>/dev/null || true
git commit -m "chore(version): bump to 0.17.0"
```

(The dated heading, tag, and GitHub release stay with the user-invoked release
cut, per AGENTS.md Versioning.)

---

## Manual smoke list (for the final report, not a commit gate)

Fresh profile (no `klad-session`) → welcome page, tab bar shows only `+`,
title "Klad" · Close the only tab → welcome (no untitled auto-create) ·
Open Folder from welcome → sidebar tree appears beside the welcome page ·
Click a file in the tree → tab opens, welcome disappears · New Note /
Open File → tab opens, welcome disappears · Ctrl+W / Ctrl+F / Ctrl+G /
Ctrl+J / Ctrl+S on welcome → no-ops, no console errors · View > Preview
checked on welcome → reverts, pane stays hidden · Quit after closing all
tabs → relaunch shows welcome · Cycle themes → welcome re-colors ·
Recent folder row on a deleted folder → statusbar flash, row pruned.

## Self-review notes

- Spec coverage: triggers (5f, 5g), folder-open-keeps-welcome (free - folder
  open creates no tabs), hide-on-activate (5e, covers `openPath`/tree clicks/
  single-instance/CLI startup), content (Task 1), guards (5c + 7a-7j),
  session clear (Task 2 steps 1-3), statusbar/title/preview neutralization
  (5d), catalogs + bump (Task 3). Approaches and non-goals live in the spec.
- Parallel readiness: strictly serial (Task 2 imports Task 1's module; Task 3
  documents Task 2's behavior): the domain forces the chain; every task
  carries a `**Depends:**` line.
- Type consistency: `WelcomeHooks` field names in Task 1 match Task 2's `5h`
  wiring; `clearSession` name matches across session.ts, its tests, and `5d`.
- Lean-plan gate (round 1) findings folded in: jsdom pragma for
  session.test.ts, statusbar reset via `newDoc()` instead of blank labels,
  test count corrected to 9, dead `isWelcomeVisible` API removed from spec and
  plan, unreachable empty-session clause removed.
