# Implementation plan: AI context awareness + assistant panel relocation

Spec: `docs/artifacts/features/ai-context-and-panel/2026-12-31-ai-context-and-panel-design.md`
Branch: `feat/ai-context-panel` (cut from the default branch `main`)
Verification: `npm test` (frontend only - no backend files change, `cargo test` not needed)
Targeted runs: `npx vitest run <file>` (works regardless of the `npm test` script mode)
Commits: Conventional Commits, one per task, at task boundaries (per repo AGENTS.md carve-out).

Versioning: canonical source is `src-tauri/tauri.conf.json` → `version`; expected bump **minor (0.17.0 → 0.18.0)**, applied by the documenter at close-out (sync `package.json` + `src-tauri/Cargo.toml`). Tasks do not touch version files.

Close-out (documenter, not a task): write two decision records in `docs/artifacts/choices/` and flip the superseded entries' status lines + `index.md` rows - `2026-12-31-ai-tool-path-active-file-decision.md` (supersedes `2026-12-18-ai-tool-path-confinement-decision.md`: with a root open, the reachable set is root ∪ active tab; rootless stays all open tabs) and `2026-12-31-ai-assistant-bottom-drawer-decision.md` (supersedes `2026-12-18-ai-assistant-pane-layout-decision.md`: bottom drawer; its revisit trigger - layout restructure - fires here).

---

### Task 1: AI file tools reach the active file outside the project

**Files:**
- Modify: `src/ai/tools.ts`
- Modify: `src/ai/prompts.ts`
- Modify: `src/ai/agent.ts:7-14`
- Modify: `src/ai/panel.ts:15-25, 77-115`
- Modify: `src/main.ts:628-638`
- Test: `src/__tests__/ai-tools.test.ts`
- Test (create): `src/__tests__/ai-prompts.test.ts`
- Test: `src/__tests__/ai-panel.test.ts:34-49`

**Depends:** none

**Interfaces:**
- Consumes: none.
- Produces (Task 3 and reviewers rely on these):
  - `resolveToolPath(input: string, root: string | null, openPaths: string[], activePath?: string | null): string | null`
  - `ToolContext { root: string | null; openPaths: string[]; activePath?: string | null }` (exported from `src/ai/tools.ts`)
  - `sameOrUnder(path: string, root: string): boolean` - newly exported from `src/ai/tools.ts`
  - `buildSystemPrompt(typstActive: boolean, active?: { path: string; inProject: boolean } | null): string` (from `src/ai/prompts.ts`)
  - `PanelDeps.activePath(): string | null` (new required dep of `initAssistantPanel`)
  - Behavior: with a root open, `read_file`/`edit_file`/`write_file` resolve paths under the root or exactly the active tab's path; `list_files` appends `open (outside the project): <abs>` when the active file is outside the root.

- [ ] **Step 1: Write the failing tests in `src/__tests__/ai-tools.test.ts`**

Add to the `describe("resolveToolPath", ...)` block (after the "without a root only open tab paths are allowed" test):

```ts
  it("with a root, the active file's exact path resolves even outside the root", () => {
    expect(resolveToolPath("/home/u/notes.md", "/proj", [], "/home/u/notes.md")).toBe("/home/u/notes.md");
  });
  it("with a root, other outside paths stay rejected even when an active file is set", () => {
    expect(resolveToolPath("/home/u/other.md", "/proj", [], "/home/u/notes.md")).toBeNull();
    expect(resolveToolPath("/etc/passwd", "/proj", [], "/home/u/notes.md")).toBeNull();
  });
  it("with a root, .. escapes that do not land on the active file stay rejected", () => {
    expect(resolveToolPath("../notes.md", "/proj", [], "/home/u/notes.md")).toBeNull();
  });
```

Add to the `describe("executeTool", ...)` block (after "list_files without root lists open paths"):

```ts
  it("list_files with a root appends the active file when it is outside the project", async () => {
    const rt = fakeRuntime({
      listDir: vi.fn(async () => [{ name: "a.md", path: "/proj/a.md", isDir: false }]),
    });
    const r = await executeTool("list_files", {}, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(r.content).toBe("/proj/a.md\nopen (outside the project): /home/u/n.md");
    expect(r.isError).toBeFalsy();
  });

  it("list_files with a root does not append the active file when it is inside the project", async () => {
    const rt = fakeRuntime({
      listDir: vi.fn(async () => [{ name: "a.md", path: "/proj/a.md", isDir: false }]),
    });
    const r = await executeTool("list_files", {}, rt, { root: "/proj", openPaths: [], activePath: "/proj/a.md" }, false);
    expect(r.content).toBe("/proj/a.md");
  });

  it("read_file reads the active file outside the root and still rejects other outside files", async () => {
    const rt = fakeRuntime({ readFile: vi.fn(async () => ({ text: "hi", encoding: "UTF-8", eol: "LF" })) });
    const ok = await executeTool("read_file", { path: "/home/u/n.md" }, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(ok).toEqual({ content: "hi" });
    const bad = await executeTool("read_file", { path: "/home/u/other.md" }, rt, { root: "/proj", openPaths: [], activePath: "/home/u/n.md" }, false);
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("active file");
  });
```

- [ ] **Step 2: Create `src/__tests__/ai-prompts.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../ai/prompts";

describe("buildSystemPrompt", () => {
  it("names the active file's exact path when it is outside the project", () => {
    const p = buildSystemPrompt(false, { path: "/home/u/n.md", inProject: false });
    expect(p).toContain("/home/u/n.md");
    expect(p).toContain("outside the project");
  });
  it("names the active file without the outside note when it is inside the project", () => {
    const p = buildSystemPrompt(false, { path: "/proj/n.md", inProject: true });
    expect(p).toContain("/proj/n.md");
    expect(p).not.toContain("outside the project");
  });
  it("omits the active-file rule when no file is open", () => {
    const p = buildSystemPrompt(false, null);
    expect(p).not.toContain("currently editing");
  });
  it("keeps the typst skill appended when active", () => {
    expect(buildSystemPrompt(true, null)).toContain("typst");
  });
});
```

- [ ] **Step 3: Run to verify the new tests fail**

Run: `npx vitest run ai-tools.test.ts ai-prompts.test.ts`
Expected: FAIL - `resolveToolPath` cases fail (extra argument ignored, outside path → null), prompt cases fail (`buildSystemPrompt` takes 1 arg / no active rule), `list_files`/`read_file` cases fail.

- [ ] **Step 4: Implement `src/ai/tools.ts`**

4a. Export `sameOrUnder` (line 33): change `function sameOrUnder(...)` to:

```ts
export function sameOrUnder(path: string, root: string): boolean {
```

4b. Extend `ToolContext` (lines 3-6):

```ts
export interface ToolContext {
  root: string | null;
  openPaths: string[];
  /** The active tab's file; with a root open, this one file is reachable even outside the root. */
  activePath?: string | null;
}
```

4c. Rewrite `resolveToolPath` (lines 42-51):

```ts
export function resolveToolPath(
  input: string,
  root: string | null,
  openPaths: string[],
  activePath?: string | null,
): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const p = input.trim();
  if (root) {
    const abs = p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) ? p : root.replace(/\/+$/, "") + "/" + p;
    if (sameOrUnder(abs, root)) return normalizePath(abs);
    if (activePath && normalizePath(abs) === normalizePath(activePath)) return normalizePath(abs);
    return null;
  }
  const hit = openPaths.find((op) => op === p || normalizePath(op).endsWith(normalizePath(p)));
  return hit ?? null;
}
```

4d. Add a branch-aware rejection message helper above `executeTool` (near `err`, line 160):

```ts
function outsideMsg(ctx: ToolContext): string {
  return ctx.root
    ? "path is outside the project and is not the active file; with a folder open, only project files and the currently active file are accessible"
    : "no open file matches this path";
}
```

4e. In `executeTool`, update the four branches:

`list_files` (lines 176-180) becomes:

```ts
    case "list_files": {
      if (!ctx.root) return { content: ctx.openPaths.join("\n") };
      const { paths, truncated } = await listProjectFiles(ctx.root, runtime.listDir);
      const lines = [paths.join("\n") + (truncated ? "\n...truncated at 400 entries" : "")];
      if (ctx.activePath && !sameOrUnder(ctx.activePath, ctx.root)) {
        lines.push(`open (outside the project): ${ctx.activePath}`);
      }
      return { content: lines.filter(Boolean).join("\n") };
    }
```

The three path-taking tools each change their guard line from
`const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths);`
+ `if (!abs) return err("path is outside the project or no open file matches");`
to:

```ts
      const abs = resolveToolPath(String(a.path ?? ""), ctx.root, ctx.openPaths, ctx.activePath);
      if (!abs) return err(outsideMsg(ctx));
```

(`read_file` lines 181-183, `edit_file` lines 195-196, `write_file` lines 215-216.)

4f. Update the `read_file` description in `toolDefs`: change `path is relative to the project root (or an open file's path when no folder is open).` to `path is relative to the project root, an open file's path when no folder is open, or the currently active file (which may lie outside the project).` (That sentence becomes stale after the access change; the `list_files` description stays as-is - its appended output line is self-describing.)

- [ ] **Step 5: Implement `src/ai/prompts.ts` (full new file content)**

```ts
import { TYPST_SKILL } from "./typstskill";

export function buildSystemPrompt(
  typstActive: boolean,
  active?: { path: string; inProject: boolean } | null,
): string {
  const activeRule = active
    ? active.inProject
      ? `- The file the user is currently editing is ${active.path} (inside the project).`
      : `- The file the user is currently editing is ${active.path} (outside the project). Read and edit it by passing this exact absolute path to the file tools.`
    : "";
  const rules = [
    "- File paths are relative to the project root (the open folder). When no folder is open, only files that are open in editor tabs are accessible.",
    activeRule,
    "- Call list_files and read_file to ground yourself in the actual files before proposing edits.",
    "- Make focused edits: one edit_file call per change, with just enough surrounding context in old_text to be unique.",
    "- The user reviews every edit before it is applied; a rejection means they want a different approach, not a retry of the same edit.",
    "- When the project is a Typst project, verify your work by calling compile_typst after edits.",
    "- Finish by summarizing what you changed in a short message.",
  ].filter(Boolean);
  const base = `You are the AI assistant inside Klad, a local text editor. You help the user with the files in their project.\n\nRules:\n${rules.join("\n")}`;
  return typstActive ? base + "\n\n" + TYPST_SKILL : base;
}
```

- [ ] **Step 6: Run the tools + prompts tests**

Run: `npx vitest run ai-tools.test.ts ai-prompts.test.ts`
Expected: PASS (all old tests still pass - `activePath` is optional and the rootless branch is untouched).

- [ ] **Step 7: Wire `activePath` through agent, panel, main**

7a. `src/ai/agent.ts` - import the shared ctx type and use it in `AgentDeps` (lines 1-2, 7-14):

```ts
import { executeTool, type ToolContext } from "./tools";
```
```ts
export interface AgentDeps {
  client: LlmClient;
  runtime: ToolRuntime;
  ctx: ToolContext;
  typstActive: boolean;
  system: string;
  tools: ToolDef[];
}
```

(`deps.ctx` is consumed only at line 100 - no other change.)

7b. `src/ai/panel.ts` - extend `PanelDeps` (after `openPaths(): string[];`):

```ts
  /** The active tab's file path (null when the tab is untitled or no tab is open). */
  activePath(): string | null;
```

Change the import at line 6 to also pull `sameOrUnder`:

```ts
import { detectTypst, sameOrUnder, toolDefs } from "./tools";
```

In `send_()` (lines 93-107), snapshot root + active path once and pass them through:

```ts
    try {
      const typstActive = await detectTypst(deps.openPaths(), deps.workspaceRoot(), deps.runtime.listDir);
      const root = deps.workspaceRoot();
      const activePath = deps.activePath();
      const active = activePath ? { path: activePath, inProject: root !== null && sameOrUnder(activePath, root) } : null;
      const controller = new AbortController();
      currentAbort = controller;
      convo = await runAgentTurn(
        convo,
        text,
        {
          client: (deps.makeClient ?? defaultMakeClient)(ai.provider, cfg),
          runtime: deps.runtime,
          ctx: { root, openPaths: deps.openPaths(), activePath },
          typstActive,
          system: buildSystemPrompt(typstActive, active),
          tools: toolDefs(typstActive),
        },
        events,
        controller.signal,
      );
```

7c. `src/main.ts` - add the dep to `initAssistantPanel` (after the `openPaths:` line, ~line 632):

```ts
  activePath: () => activeTab()?.meta.path ?? null,
```

(`activeTab()` is already defined at `main.ts:156-158`.)

7d. `src/__tests__/ai-panel.test.ts` - add to the `base` object in the `deps()` factory (after `openPaths: () => [] as string[],`):

```ts
    activePath: () => null as string | null,
```

And add this test inside `describe("initAssistantPanel", ...)` (model it on the existing send-flow tests - set the input, click `assistantSend`, `await flush()`):

```ts
  it("the system prompt sent to the client names the active file when it is outside the root", async () => {
    let seenSystem = "";
    const capturing: LlmClient = {
      buildRequest: (_c, system) => {
        seenSystem = system;
        return { url: "http://x", headers: {}, body: {} };
      },
      consume: async () => ({ role: "assistant", text: "ok" }),
    };
    initAssistantPanel(
      deps({
        workspaceRoot: () => "/w",
        openPaths: () => [],
        activePath: () => "/outside/notes.md",
        makeClient: vi.fn(() => capturing),
      }),
    );
    (document.getElementById("assistant-input") as HTMLTextAreaElement).value = "hi";
    click("assistantSend");
    await flush();
    expect(seenSystem).toContain("/outside/notes.md");
    expect(seenSystem).toContain("outside the project");
  });
```

- [ ] **Step 8: Run the full frontend suite**

Run: `npm test`
Expected: PASS - all of `src/__tests__/` green (ai-agent, ai-panel, ai-tools, ai-prompts, uilayout, etc.).

- [ ] **Step 9: Commit**

```bash
git add src/ai/tools.ts src/ai/prompts.ts src/ai/agent.ts src/ai/panel.ts src/main.ts \
        src/__tests__/ai-tools.test.ts src/__tests__/ai-prompts.test.ts src/__tests__/ai-panel.test.ts
git commit -m "feat(ai): let the file tools reach the active file outside the project"
```

---

### Task 2: Assistant panel becomes a bottom drawer

**Files:**
- Modify: `index.html:10-49`
- Modify: `src/styles.css` (blocks at ~62-66, ~508-517, ~956-999)
- Modify: `src/uilayout.ts`
- Test: `src/__tests__/uilayout.test.ts`

**Depends:** none (file set is disjoint from Task 1's - they run in parallel)

**Interfaces:**
- Consumes: none.
- Produces (Task 3 and reviewers rely on these):
  - DOM: `#content` = [`#sidebar`, `#sidebar-handle`, `#main-col`]; `#main-col` = [`#panes-row`(`#editor`, `#welcome`, `#preview-handle`, `#preview`), `#assistant-handle`, `#assistant`]. Adjacencies preserved for the four `:has()`/`+` CSS rules.
  - CSS vars: `--assistant-h` (set on `#content`, default 240px) replaces `--assistant-w`.
  - `UiLayout { sidebarWidth, previewWidth, assistantHeight: number, sidebarHidden }`; constants `ASSISTANT_H_MIN = 120`, `ASSISTANT_H_MAX = 4096`; `assistantHeightBounds(contentHeight: number): { min: number; max: number }` (max = contentHeight − 240 for the editor row).
  - `.pane-handle.row` class = horizontal drag strip; `body.pane-resizing-row` drag state.
  - Old `assistantWidth` in the `klad-ui` localStorage payload is silently ignored (no migration).

- [ ] **Step 1: Rewrite the assistant-layout tests in `src/__tests__/uilayout.test.ts`**

1a. Update the import block (lines 3-19): remove `ASSISTANT_MAX, ASSISTANT_MIN, assistantBounds`; add `ASSISTANT_H_MAX, ASSISTANT_H_MIN, assistantHeightBounds`.

1b. Replace every `assistantWidth: <n>` literal in the file with `assistantHeight: <n>` (fixtures and assertions in the `parseUiLayout`, `localStorage round-trip`, `applyUiLayout / getUiLayout`, and `initPanelSplitters` describes). The "accepts a valid layout unchanged" test becomes:

```ts
  it("accepts a valid layout unchanged", () => {
    const good: UiLayout = {
      sidebarWidth: 300,
      previewWidth: 420,
      assistantHeight: 240,
      sidebarHidden: true,
    };
    expect(parseUiLayout(good)).toEqual(good);
  });
```

1c. Replace the whole `describe("assistant pane layout", ...)` block (lines 157-183) with:

```ts
describe("assistant bottom drawer layout", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = `<main id="content"><aside id="sidebar"></aside><div id="sidebar-handle"></div><div id="main-col"><div id="panes-row"><div id="editor"></div><div id="preview-handle"></div><div id="preview"></div></div><div class="pane-handle row" id="assistant-handle"></div><section id="assistant"></section></div></main>`;
  });
  afterEach(() => localStorage.clear());

  it("parseUiLayout defaults assistantHeight when absent (old layout data)", () => {
    const l = parseUiLayout({ sidebarWidth: 300, previewWidth: 400, sidebarHidden: true });
    expect(l.assistantHeight).toBe(DEFAULT_UI_LAYOUT.assistantHeight);
  });

  it("old assistantWidth values are ignored, not migrated", () => {
    const l = parseUiLayout({ assistantWidth: 320 });
    expect(l.assistantHeight).toBe(DEFAULT_UI_LAYOUT.assistantHeight);
    expect("assistantWidth" in l).toBe(false);
  });

  it("clamps assistantHeight into bounds", () => {
    expect(parseUiLayout({ assistantHeight: 99999 }).assistantHeight).toBe(ASSISTANT_H_MAX);
    expect(parseUiLayout({ assistantHeight: 10 }).assistantHeight).toBe(ASSISTANT_H_MIN);
  });

  it("applyUiLayout sets --assistant-h on #content", () => {
    applyUiLayout({ ...DEFAULT_UI_LAYOUT, assistantHeight: 340 });
    expect(document.getElementById("content")!.style.getPropertyValue("--assistant-h")).toBe("340px");
  });

  it("assistantHeightBounds leaves 240px for the editor row", () => {
    expect(assistantHeightBounds(800)).toEqual({ min: 120, max: 560 });
    expect(assistantHeightBounds(200)).toEqual({ min: 120, max: 120 });
  });

  it("assistant handle drag resizes the drawer height within clamps and saves", () => {
    const content = document.getElementById("content")!;
    vi.spyOn(content, "getBoundingClientRect").mockReturnValue(
      { left: 0, right: 1000, width: 1000, top: 0, bottom: 800, height: 800, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
    );
    applyUiLayout({ ...DEFAULT_UI_LAYOUT, assistantHeight: 240 });
    initPanelSplitters();
    const handle = document.getElementById("assistant-handle")!;
    handle.setPointerCapture = () => {};
    // jsdom has no PointerEvent constructor; listeners only read clientY, so MouseEvent works
    handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientY: 650 }));
    handle.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientY: 650 }));
    expect(getUiLayout().assistantHeight).toBe(150); // 800 - 650
    handle.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientY: 0 }));
    expect(getUiLayout().assistantHeight).toBe(560); // clamped: 800 - 240 editor row
    handle.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(JSON.parse(localStorage.getItem("klad-ui")!).assistantHeight).toBe(560);
  });

  it("dblclick on the assistant handle resets height to default and saves", () => {
    applyUiLayout({ ...DEFAULT_UI_LAYOUT, assistantHeight: 400 });
    initPanelSplitters();
    document.getElementById("assistant-handle")!.dispatchEvent(new Event("dblclick"));
    expect(getUiLayout().assistantHeight).toBe(DEFAULT_UI_LAYOUT.assistantHeight);
    expect(localStorage.getItem("klad-ui")).not.toBeNull();
  });
});
```

Also update the two other DOM fixtures (`applyUiLayout / getUiLayout` and `initPanelSplitters` beforeEach, lines 90 and 119) to the nested structure so they mirror real markup:

```ts
document.body.innerHTML = `<main id="content"><aside id="sidebar"></aside><div id="sidebar-handle"></div><div id="main-col"><div id="panes-row"><div id="editor"></div><div id="preview-handle"></div><div id="preview"></div></div><div class="pane-handle row" id="assistant-handle"></div><section id="assistant"></section></div></main>`;
```

(For the `initPanelSplitters` fixture keep the existing `style="width:1000px;position:relative;"` on `#content`.)

- [ ] **Step 2: Run to verify the new tests fail**

Run: `npx vitest run uilayout.test.ts`
Expected: FAIL - `assistantHeight`/`assistantHeightBounds`/`ASSISTANT_H_*` don't exist (import error), `--assistant-h` unset.

- [ ] **Step 3: Restructure `index.html` (`#content`, lines 10-49)**

Wrap editor/welcome/preview in `#panes-row` and move the assistant to the bottom of a new `#main-col`. The final structure (assistant inner markup is unchanged - lines 31-46 move as a block):

```html
    <main id="content">
      <aside id="sidebar" hidden>
        <div id="sidebar-title"></div>
        <div id="tree"></div>
      </aside>
      <div class="pane-handle" id="sidebar-handle"></div>
      <div id="main-col">
        <div id="panes-row">
          <div id="editor"></div>
          <div id="welcome" hidden>
            <!-- lines 18-28 unchanged: welcome-card, buttons, recents -->
          </div>
          <div class="pane-handle" id="preview-handle"></div>
          <div id="preview" hidden></div>
        </div>
        <div class="pane-handle row" id="assistant-handle"></div>
        <section id="assistant" hidden>
          <!-- lines 32-45 unchanged: header, msgs, input row -->
        </section>
      </div>
    </main>
```

Key adjacency invariants (all four sibling-combinator rules keep working): `#editor` + `#welcome` adjacent in `#panes-row`; `#preview-handle` + `#preview` adjacent in `#panes-row`; `#assistant-handle` + `#assistant` adjacent in `#main-col`; `#sidebar` + `#sidebar-handle` adjacent in `#content`.

- [ ] **Step 4: Update `src/styles.css`**

4a. After the `#content` rule (lines 62-66) add:

```css
#main-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
#panes-row {
  flex: 1;
  display: flex;
  min-height: 0;
}
```

4b. In the `.pane-handle` block (lines 508-517) add after `body.pane-resizing { ... }`:

```css
.pane-handle.row {
  width: auto;
  height: 5px;
  cursor: row-resize;
}
body.pane-resizing-row { cursor: row-resize; user-select: none; }
```

4c. Replace the `#assistant` rule (lines 957-966) - width column becomes height drawer:

```css
#assistant {
  display: flex;
  flex-direction: column;
  flex: none;
  height: var(--assistant-h, 240px);
  min-height: 120px;
  background: var(--panel-bg);
  border-top: 1px solid var(--border);
  overflow: hidden;
}
```

(`#assistant[hidden]`, `#assistant-handle:has(+ #assistant[hidden])`, header/msgs/input rules stay unchanged.)

4d. In `.assistant-msg` (lines 994-999) add a readability cap for the wide drawer:

```css
.assistant-msg {
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  padding: 6px 10px;
  overflow-wrap: break-word;
  max-width: 960px;
}
```

- [ ] **Step 5: Update `src/uilayout.ts`**

5a. Header comment (line 1):

```ts
// Panel layout state + splitter drag logic (sidebar column, editor/preview row, assistant bottom drawer).
```

5b. Interface + defaults + constants (lines 3-22):

```ts
export interface UiLayout {
  sidebarWidth: number;
  previewWidth: number;
  assistantHeight: number;
  sidebarHidden: boolean;
}

export const DEFAULT_UI_LAYOUT: UiLayout = {
  sidebarWidth: 220,
  previewWidth: 380,
  assistantHeight: 240,
  sidebarHidden: false,
};
export const SIDEBAR_MIN = 140;
export const SIDEBAR_MAX = 480;
export const PREVIEW_MIN = 200;
export const PREVIEW_MAX = 3200;
export const ASSISTANT_H_MIN = 120;
export const ASSISTANT_H_MAX = 4096;
export const EDITOR_MIN = 240;
/** Minimum height left for the editor+preview row when dragging the assistant drawer. */
const PANES_MIN_H = 240;
```

5c. Replace `assistantBounds` (lines 42-51) with:

```ts
export function assistantHeightBounds(contentHeight: number): { min: number; max: number } {
  return { min: ASSISTANT_H_MIN, max: Math.max(ASSISTANT_H_MIN, contentHeight - PANES_MIN_H) };
}
```

5d. `parseUiLayout` (lines 66-69) - swap the `assistantWidth` entry for:

```ts
    assistantHeight:
      typeof o.assistantHeight === "number"
        ? clampPaneWidth(o.assistantHeight, ASSISTANT_H_MIN, ASSISTANT_H_MAX)
        : DEFAULT_UI_LAYOUT.assistantHeight,
```

(Old stored `assistantWidth` keys are simply not read - no migration.)

5e. `applyUiLayout` (line 105): replace `content.style.setProperty("--assistant-w", ...)` with:

```ts
    content.style.setProperty("--assistant-h", `${s.assistantHeight}px`);
```

5f. `initPanelSplitters`: make the drag-state body class axis-aware. In `wire` (lines 129-151) add an `axis` parameter and use it for the class:

```ts
  const wire = (
    handle: HTMLElement,
    onMove: (e: PointerEvent) => void,
    resetSelf: () => void,
    axis: "x" | "y" = "x",
  ) => {
    const dragClass = axis === "y" ? "pane-resizing-row" : "pane-resizing";
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add(dragClass);
      const move = (ev: PointerEvent) => onMove(ev);
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        document.body.classList.remove(dragClass);
        saveUiLayout(getUiLayout());
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
    handle.addEventListener("dblclick", resetSelf);
  };
```

In `reset` (lines 120-127) change the assistant branch to:

```ts
    else s.assistantHeight = DEFAULT_UI_LAYOUT.assistantHeight;
```

Replace the assistant drag callback (lines 177-198) - height from the content rect bottom:

```ts
  // The assistant pane is optional markup: only wire its handle when present.
  if (assistantHandle) {
    wire(
      assistantHandle,
      (e) => {
        const rect = content.getBoundingClientRect();
        const b = assistantHeightBounds(rect.height);
        const s = getUiLayout();
        s.assistantHeight = clampPaneWidth(rect.bottom - e.clientY, b.min, b.max);
        applyUiLayout(s);
      },
      () => reset("assistant"),
      "y",
    );
  }
```

(Sidebar and preview callbacks are unchanged - `clientX` vs the content rect still works because `#panes-row`'s right edge is still `#content`'s right edge.)

- [ ] **Step 6: Run the layout tests**

Run: `npx vitest run uilayout.test.ts`
Expected: PASS.

- [ ] **Step 7: Run the full frontend suite**

Run: `npm test`
Expected: PASS - including `ai-panel.test.ts` (its fixture is the isolated assistant subtree, unaffected by the DOM move).

- [ ] **Step 8: Commit**

```bash
git add index.html src/styles.css src/uilayout.ts src/__tests__/uilayout.test.ts
git commit -m "feat(ui): dock the assistant panel as a bottom drawer"
```

---

### Task 3: Documentation and changelog

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `README.md`
- Modify: `AGENTS.md`

**Depends:** Task 1, Task 2

**Interfaces:**
- Consumes: Task 1 behavior (active-file access + prompt injection), Task 2 behavior (bottom drawer, `--assistant-h`).
- Produces: user-facing docs matching the shipped behavior.

- [ ] **Step 1: Update `CHANGELOG.md`**

Add to the `[Unreleased]` section under `### Changed` (create the section if absent; Keep a Changelog 1.1.0 style):

```markdown
- The AI assistant panel is now a resizable bottom drawer below the editor and preview panes, instead of a column squeezed between them.
- With a folder open, the AI assistant can also read and edit the file you are currently editing when it lies outside the folder, and it is told which file is active. Without a folder, files open in tabs remain accessible.
```

- [ ] **Step 2: Update `README.md`**

Find the AI-assistant section (`grep -n -i "assistant\|AI" README.md`) and update two facts:
- panel location: bottom drawer under the editor and preview panes, height-resizable, toggled from the View menu;
- file access: with a folder open, project files plus the currently active file (even outside the folder); without a folder, files open in tabs.

- [ ] **Step 3: Update `AGENTS.md`**

- Key Facts, AI bullet: change "tool paths are confined to the workspace root or open tabs" to "tool paths are confined to the workspace root plus the active tab (all open tabs when no root is open)".
- Key Facts, AI bullet: append to the panel sentence that the assistant panel is a bottom drawer spanning the editor and preview panes.
- Components table, AI assistant row: update the Purpose wording to mention the bottom-drawer panel and active-file access.

- [ ] **Step 4: Verify no stale references remain**

```bash
grep -rnE "assistant-w|assistantWidth|assistantBounds|ASSISTANT_MIN|ASSISTANT_MAX" src/ index.html
grep -n "workspace root or open tabs" AGENTS.md README.md
```

Expected: both empty (no stale drawer-width leftovers of any naming - the new `ASSISTANT_H_*` constants intentionally don't match - and no stale confinement wording).

- [ ] **Step 5: Run the full suite once more**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add CHANGELOG.md README.md AGENTS.md
git commit -m "docs: assistant drawer and active-file AI access"
```

---

## Close-out (orchestrator → documenter, not a task)

- Report to `docs/artifacts/features/ai-context-and-panel/2026-12-31-ai-context-and-panel-report.md`.
- Two decision records in `docs/artifacts/choices/` + `index.md` rows + superseded status flips (see plan header).
- Version bump: minor 0.17.0 → 0.18.0 (`src-tauri/tauri.conf.json`, sync `package.json`, `src-tauri/Cargo.toml`), `[Unreleased]` → `0.18.0` heading only if the user asks to cut the release in the same pass - otherwise the bump commit stays separate from release cutting (repo policy: releases are deliberate).
