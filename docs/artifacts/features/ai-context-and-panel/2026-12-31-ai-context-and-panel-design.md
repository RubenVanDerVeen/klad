# AI context awareness + assistant panel relocation - Design

Status: Final (pending user approval)

## Problem

1. **AI file access bug.** With a project (workspace root) open, the AI's file tools only see the project. A file the user opened *outside* the project root is unreachable: `read_file`/`edit_file`/`write_file` reject its absolute path, relative paths resolve against the root and miss, and `list_files` never lists it. The AI also has no idea which file the user currently has open.
2. **Assistant panel placement.** The chat panel is a fixed-width column between the editor pane and the preview pane. It splits source from render and steals width from both, making it hard to read and work.

## Recon findings (2026-12-31, explore agent)

### File access (src/ai/)

- `resolveToolPath` (`src/ai/tools.ts:42-51`): the open-tab allowlist is consulted **only when `root === null`**. With a root set:
  - relative path → joined onto root (outside files can't be named);
  - absolute path outside root → `sameOrUnder` fails → `null`.
- Error message on all three path-taking tools: `"path is outside the project or no open file matches"` (`tools.ts:181-183, 195-196, 215-216`).
- `list_files` returns only the project walk (`listProjectFiles`, `tools.ts:55-87`) - open files outside the root are invisible to the model.
- **No active-file awareness anywhere in `src/ai/`** (zero grep hits). `main.ts:632` passes all open tab paths (`openPaths`), active or not. Active tab is trackable via `src/tabs.ts` `TabCollection { tabs, activeId }`.
- System prompt (`src/ai/prompts.ts:7`): "File paths are relative to the project root (the open folder). When no folder is open, only files that are open in editor tabs are accessible."
- Backend commands are unrestricted by design; confinement lives only in the frontend tools layer (`src/ai/tools.ts`).
- Repo AGENTS.md *already documents* the intended semantics as "confined to the workspace root **or open tabs**" - the code and decision record lag the docs.

### Prior decisions (docs/artifacts/choices/)

- `2026-12-18-ai-tool-path-confinement-decision.md`: with a root open, paths resolve against it and escapes are rejected; without a root, only open tabs resolve. Revisit trigger: "every new tool must state its own confinement rule in `src/ai/tools.ts` or this record is superseded." The record nowhere permits open-tab access *while a root is open* - today's code matches it literally; this is bug A.
- `2026-12-18-ai-assistant-pane-layout-decision.md`: assistant is a third column with its own splitter. Floating/overlay explicitly rejected ("abandons the docked-pane model"). DOM-order constraint: `#welcome` must stay `#editor`'s immediate next sibling (`#editor:has(+ #welcome:not([hidden]))` rule). Revisit triggers: "the layout gains a fourth pane or the welcome visibility rule is rewritten."

### Panel layout

- DOM order inside `#content` (flex row, `styles.css:62-66`): `#sidebar` → `#sidebar-handle` → `#editor` (flex:1) → `#welcome` → `#assistant-handle` → `#assistant` → `#preview-handle` → `#preview` (flex:none, `--preview-w` 380px).
- `#assistant` (`styles.css:957-974`): flex column, width `var(--assistant-w, 320px)`, min 220 / max 600, `hidden` attribute toggled by `setVisible` (`src/ai/panel.ts:134-137`).
- Resize: `src/uilayout.ts` - `assistantWidth` (default 320) persisted in localStorage `"klad-ui"`, applied as CSS var; splitter drag via pointer capture (`wire`, `:178-197`); bounds from sibling widths (`assistantBounds`, `:42-51`).
- Toggle: View menu CheckMenuItem → `actions.toggleAssistant` → `setVisible`; panel Close button hides + unchecks.
- No `position: fixed` / z-index layer system anywhere; dialogs are native `<dialog>` with `::backdrop`. `#preview-error` (sticky, `z-index: 5`) is the only in-pane floating precedent.
- Preview pane is `hidden` for non-previewable files - placement tied to the preview pane inherits that visibility problem.

### Tests

- `src/__tests__/ai-tools.test.ts`: covers root-only and rootless-open-tabs cases; **no test for root open + file outside root + open in a tab** (the exact gap behind bug A).
- `ai-panel.test.ts` ("setVisible toggles the pane"), `uilayout.test.ts` ("applyUiLayout sets --assistant-w on #content"), `ai-agent.test.ts`, `ai-runtime/​-chat/-approval/-diff/-sse/-anthropic/-openai/-settings-dialog.test.ts`.

## Decisions (user, 2026-12-31)

1. **Panel placement:** bottom drawer spanning the content width (docked under editor + preview, height-resizable, toggleable). Rejected: floating overlay (abandons docked-pane model, new drag/z-index plumbing), far-right column (still steals editor width), bottom-of-preview (chat would vanish when the preview pane is hidden; 380px is cramped).
2. **File access with a project open:** project files + the **active tab's file only** (stricter than project + all open tabs). The rootless case (no folder open) keeps today's behavior: all open tabs resolve.
3. **Location awareness:** active file path only (no cursor line/selection).

## Final design

### A. AI file access: project + active tab

**Access rule** (frontend tools layer only; backend commands stay unrestricted by design):

- Workspace root open: a path resolves iff it is under the root (`sameOrUnder`) **or** it equals the active tab's path after the same normalization used elsewhere. Only the active file is exempt - other open tabs outside the root, `..` escapes, and unrelated absolute paths are still rejected.
- No root: unchanged - exact-or-suffix match against open tab paths.

**Changes:**

- `resolveToolPath(input, root, openPaths)` → `resolveToolPath(input, root, openPaths, activePath: string | null)` (`src/ai/tools.ts`). Rooted branch adds the active-file equality exemption; rootless branch untouched.
- `ctx` grows `activePath: string | null`: `AgentDeps.ctx` type (`src/ai/agent.ts`), built per send in `send_()` (`src/ai/panel.ts`) - snapshot-per-turn semantics unchanged.
- `list_files` with a root open: project walk, plus the active file's absolute path appended (distinguishable from project-relative entries) when it lies outside the root, so the model can discover it. Rootless `list_files` unchanged.
- System prompt: `buildSystemPrompt(typstActive)` gains the active-file context (path + whether it is inside or outside the project). Built per send already (`send_`), so tab switches between turns are picked up. Rules text states: project paths are root-relative; the currently active file is accessible even outside the project (use its exact absolute path); without a folder, open tabs are accessible. When no file is open, say so.
- Rejection error messages updated to name the actual policy (rooted: outside the project and not the active file; rootless: no open file matches).
- `src/main.ts`: panel deps gain `activePath: () => activeTab()?.meta.path ?? null` (lazy getter, mirroring the `workspaceRoot`/`openPaths` idiom; `activeTab()` already exists at `main.ts:156`).

**Not in scope:** auto-injecting the active file's content, cursor/selection context, read access to non-active outside tabs.

### B. Assistant panel: bottom drawer

**DOM** (`index.html`) - `#content` (flex row) keeps `#sidebar` + `#sidebar-handle` full-height at the left; the rest nests:

```
#content (flex row)
├── #sidebar
├── #sidebar-handle
└── #main-col            (new, flex column)
    ├── #panes-row       (new, flex row)
    │   ├── #editor
    │   ├── #welcome
    │   ├── #preview-handle
    │   └── #preview
    ├── #assistant-handle  (horizontal drag strip, directly above the pane)
    └── #assistant         (hidden attr toggling unchanged)
```

All sibling-combinator rules survive because each adjacency is preserved: `#editor:has(+ #welcome:not([hidden]))` (editor/welcome adjacent in `#panes-row`), `#preview-handle:has(+ #preview[hidden])`, `#assistant-handle:has(+ #assistant[hidden])` (adjacent in `#main-col`), `#sidebar[hidden] + #sidebar-handle`.

**CSS** (`src/styles.css`):

- `#main-col { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }`
- `#panes-row { flex: 1; display: flex; min-height: 0; }` (takes over the old flat-row role for editor/welcome/preview).
- `#assistant`: drop `width`/`min-width`/`max-width`/`border-left`; gain `flex: none; height: var(--assistant-h, 240px); min-height: 120px; border-top: 1px solid var(--border);`. Column-internal layout (header / msgs / input row) unchanged - no bubble `max-width` exists today; add one (e.g. ~960px) so chat lines stay readable in a wide drawer.
- Horizontal handle: `#assistant-handle` variant of `.pane-handle` - `width: auto; height: 5px; cursor: row-resize;` plus a `body.pane-resizing-row { cursor: row-resize; user-select: none; }` class for the drag state (existing `body.pane-resizing` stays `col-resize`).
- Editor and preview panes are untouched horizontally; the drawer only takes vertical space from `#panes-row`. The chat no longer disappears with the preview pane, and editor↔render adjacency is restored.

**uiLayout** (`src/uilayout.ts`):

- `UiLayout.assistantWidth` → `assistantHeight` (default 240, `ASSISTANT_H_MIN = 120`); `parseUiLayout` clamps it; stale `assistantWidth` values in the `klad-ui` localStorage payload are ignored by the tolerant shape-check (no migration code).
- `applyUiLayout` sets `--assistant-h` on `#content` (CSS var inherits; same pattern as today).
- `assistantBounds(...)` (width math) is replaced by a height-bounds function: min 120, max leaves the editor row a minimum usable height (computed from the content rect at drag time).
- Splitter: `wire()` is direction-agnostic (callback-based) - the assistant handle's `onMove` uses `e.clientY` vs the content rect bottom (`height = rect.bottom - e.clientY`), clamped; dblclick resets to 240; the drag-state body class becomes axis-aware. Sidebar/preview drag callbacks are unchanged (clientX vs the same content rect still works: the row's right edge is still the content's right edge).

**Visibility:** unchanged - `hidden` attribute, View-menu check item, panel Close button.

### Tests

- `ai-tools.test.ts` (node env, pure functions): rooted + active-file-exact-path resolves; rooted + different outside path rejected; rooted + `..` escape still rejected; `list_files` rooted includes the outside active file; rootless cases unchanged; prompt content (active path present/absent, inside/outside phrasing).
- `ai-panel.test.ts`: deps factory gains `activePath`; no DOM-position assertions exist (isolated subtree fixture) - unaffected by the move.
- `uilayout.test.ts`: fixtures updated to the nested DOM; `--assistant-h` assertions; height-bounds tests; clientY splitter drag test.

### Documentation & decision records

- `README.md`, `CHANGELOG.md` (`[Unreleased]`), repo `AGENTS.md` (Key Facts "or open tabs" wording, AI component row) - user-visible behavior changes.
- Two new decision records in `docs/artifacts/choices/` superseding `2026-12-18-ai-tool-path-confinement-decision.md` (new rule: root ∪ active tab when rooted, all tabs when rootless) and `2026-12-18-ai-assistant-pane-layout-decision.md` (bottom drawer; the old record's revisit trigger - "welcome visibility rule is rewritten" / layout restructure - fires here). Old entries' status flipped to superseded, `index.md` rows added.
- Version: minor bump expected (0.17.0 → 0.18.0) at close-out; canonical source `src-tauri/tauri.conf.json`, sync `package.json` + `src-tauri/Cargo.toml`.

### Task shape (for the plan)

1. Task 1 - file access: `src/ai/tools.ts`, `src/ai/prompts.ts`, `src/ai/agent.ts` (ctx type), `src/ai/panel.ts`, `src/main.ts`, `src/__tests__/ai-tools.test.ts`, `src/__tests__/ai-panel.test.ts`. Depends: none.
2. Task 2 - bottom drawer: `index.html`, `src/styles.css`, `src/uilayout.ts`, `src/__tests__/uilayout.test.ts`. Depends: none. (Task 1 and Task 2 touch disjoint file sets → parallelizable.)
3. Task 3 - docs + changelog: `README.md`, `CHANGELOG.md`, `AGENTS.md`. Depends: Task 1, Task 2.
