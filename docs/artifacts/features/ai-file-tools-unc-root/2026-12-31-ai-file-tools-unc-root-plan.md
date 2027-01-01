# Plan: AI file tools - OS-native path resolution and verified writes

- **Feature:** `ai-file-tools-unc-root`
- **Date:** 2026-12-31
- **Spec:** `docs/artifacts/features/ai-file-tools-unc-root/2026-12-31-ai-file-tools-unc-root-design.md` (read it first - problem, root cause, carried decisions)
- **Branch:** `fix/ai-file-tools-unc-root` (cut from the default branch; the orchestrator creates it and commits the spec + plan as the first `docs:` commit)
- **Verification commands:** `npm test` (Vitest, run from repo root) and `cd src-tauri && cargo test`
- **Commits:** Conventional Commits 1.0.0, one commit per task, hook is `.githooks/commit-msg` (run `git config core.hooksPath .githooks` once if `git commit` is not being checked). Never push; the shipper/user decides.
- **Catalog discipline:** this fix adds **no** Tauri commands, permissions, dependencies, dialogs, or CSS. `src-tauri/`, `src/fileio.ts`, `index.html`, `styles.css`, `package.json`, `src-tauri/Cargo.toml` must stay untouched - if a task seems to need one of them, stop and report a scope alarm instead.
- **Close-out (documenter, not a plan task):** patch bump `v0.19.0` → `v0.19.1` (`src-tauri/tauri.conf.json` → `version`, sync `package.json` and `src-tauri/Cargo.toml`); new decision record superseding `docs/artifacts/choices/2026-12-31-ai-tool-path-active-file-decision.md`'s "same `normalizePath` used elsewhere" clause (reachable set unchanged; `normalizePath` becomes comparison-only, the resolver returns OS-native paths; leading-`\` input counts as absolute-shaped and root-relative input carries no leading separator - the implemented rule) + `index.md` row; README freshness check (its AI claims already describe the fixed behavior); feature report.

## Task 1: OS-native path resolution in `src/ai/tools.ts`

**Files:**
- Modify: `src/ai/tools.ts` (lines 20-60: `normalizePath` stays, `sameOrUnder` fold fix, `resolveToolPath` rewrite; lines 105-165: `toolDefs` path descriptions)
- Test: `src/__tests__/ai-tools.test.ts` (extend the `resolveToolPath` describe; add new describes)

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `resolveToolPath(input: string, root: string | null, openPaths: string[], activePath?: string | null): string | null` - unchanged signature, but the returned string is now an **OS-native path**: the verbatim root plus a separator-joined suffix (`\` for Windows-style roots: `\\server\share`, `//server/share`, `X:\…`; `/` for POSIX roots), or the active tab's stored path verbatim, or (rootless) the matched open tab's path. `sameOrUnder(path: string, root: string): boolean` - unchanged signature; comparison is case-insensitive iff the **raw** root is Windows-style. Private helpers `isAbsoluteInput`, `isWindowsStyle`.

**Repo facts for this task:** plain TypeScript, no path library, no new imports needed. Existing tests in `src/__tests__/ai-tools.test.ts` use `describe/it/expect` from Vitest with pure-function calls - the resolver is string-in/string-out, so Windows paths are testable as plain strings on Linux. The current `resolveToolPath` (src/ai/tools.ts:44-60) returns `normalizePath(abs)` - a synthetic POSIX string that destroys UNC prefixes (`\\server\share` → `/server/share`) and mangles drive letters (`C:\x` → `/C:/x`), which the backend then hands to raw `std::fs`. `list_files` already passes native paths and must not change.

- [ ] **Step 1: Write the failing regression tests**

Append to `src/__tests__/ai-tools.test.ts` (inside the existing top-level scope, after the current `resolveToolPath` describe block):

```typescript
describe("resolveToolPath on a UNC root (Windows)", () => {
  const root = "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp";
  const active = "C:\\Users\\ruben\\Downloads\\test.md";

  it("joins forward-slash relative paths with backslashes", () => {
    expect(resolveToolPath("config/config-general.typ", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ",
    );
  });
  it("joins backslash relative paths", () => {
    expect(resolveToolPath("config\\config-general.typ", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ",
    );
  });
  it("resolves deep relative paths", () => {
    expect(resolveToolPath("deliverables/literature-review/refs/literature-review.bib", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\deliverables\\literature-review\\refs\\literature-review.bib",
    );
  });
  it("resolves root-level relative file names", () => {
    expect(resolveToolPath("tmp-klad-probe.txt", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\tmp-klad-probe.txt",
    );
  });
  it("accepts the byte-identical UNC path that list_files returns", () => {
    const p = "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ";
    expect(resolveToolPath(p, root, [], null)).toBe(p);
  });
  it("reconstructs a native path from a forward-slash UNC form", () => {
    expect(
      resolveToolPath("/192.168.178.205/nextcloud/users/ruben/05_projects/lr-rp/config/config-general.typ", root, [], null),
    ).toBe("\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ");
  });
  it("reconstructs a native path from a single-backslash UNC form", () => {
    expect(
      resolveToolPath("\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ", root, [], null),
    ).toBe("\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\config\\config-general.typ");
  });
  it("resolves the active outside-root file to the tab's stored path", () => {
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], active)).toBe(active);
  });
  it("resolves an escaped-backslash form of the active file", () => {
    expect(resolveToolPath("C:\\\\Users\\\\ruben\\\\Downloads\\\\test.md", root, [], active)).toBe(active);
  });
  it("rejects the active file's path once it is no longer active", () => {
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], null)).toBeNull();
  });
  it("treats C:\\ and C:/ forms identically", () => {
    expect(resolveToolPath("C:/Users/ruben/Downloads/test.md", root, [], active)).toBe(active);
    expect(resolveToolPath("C:\\Users\\ruben\\Downloads\\test.md", root, [], null)).toBeNull();
    expect(resolveToolPath("C:/Users/ruben/Downloads/test.md", root, [], null)).toBeNull();
  });
  it("treats a plain word as a project-relative file name (no sentinel)", () => {
    expect(resolveToolPath("active", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\active",
    );
  });
  it("rejects .. escapes and unrelated absolute paths", () => {
    expect(resolveToolPath("../outside.txt", root, [], null)).toBeNull();
    expect(resolveToolPath("\\\\other\\share\\x.typ", root, [], null)).toBeNull();
  });
  it("folds case under a Windows-style root but preserves input case in the result", () => {
    expect(resolveToolPath("CONFIG/CONFIG-GENERAL.TYP", root, [], null)).toBe(
      "\\\\192.168.178.205\\nextcloud\\users\\ruben\\05_projects\\lr-rp\\CONFIG\\CONFIG-GENERAL.TYP",
    );
  });
  it("returns the root itself when asked for it", () => {
    expect(resolveToolPath(root, root, [], null)).toBe(root);
  });
});

describe("resolveToolPath on a drive-letter root (Windows)", () => {
  it("joins with backslashes", () => {
    expect(resolveToolPath("notes/a.md", "N:\\05_projects\\lr-rp", [], null)).toBe("N:\\05_projects\\lr-rp\\notes\\a.md");
  });
  it("accepts drive-absolute input case-insensitively", () => {
    expect(resolveToolPath("n:/05_projects/lr-rp/notes/a.md", "N:\\05_projects\\lr-rp", [], null)).toBe(
      "N:\\05_projects\\lr-rp\\notes\\a.md",
    );
  });
});

describe("resolveToolPath on a POSIX root stays POSIX", () => {
  it("keeps forward-slash joins and exact case (case-insensitivity is Windows-only)", () => {
    expect(resolveToolPath("SRC/MAIN.TS", "/home/u/proj", [], null)).toBe("/home/u/proj/SRC/MAIN.TS");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/ai-tools.test.ts`
Expected: the new UNC/drive-letter cases FAIL (the current code returns synthetic POSIX strings like `/192.168.178.205/...` or `/C:/Users/...`, or splices UNC input onto the root). The pre-existing POSIX cases still PASS.

- [ ] **Step 3: Implement the resolver in `src/ai/tools.ts`**

Keep `normalizePath` exactly as it is (it is the comparison space). Replace `sameOrUnder` (tools.ts:35-42) and `resolveToolPath` (tools.ts:44-60) with:

```typescript
/** Windows-style path: UNC (either slash style) or a drive letter. */
function isWindowsStyle(p: string): boolean {
  return p.startsWith("\\") || p.startsWith("//") || /^[A-Za-z]:[\\/]/.test(p);
}

/** Absolute-shaped input: POSIX root, UNC (either slash style), or a Windows drive letter. */
function isAbsoluteInput(p: string): boolean {
  return p.startsWith("/") || p.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(p);
}

export function sameOrUnder(path: string, root: string): boolean {
  const p = normalizePath(path);
  const r = normalizePath(root);
  const fold = isWindowsStyle(root); // windows-style root: case-insensitive compare
  const a = fold ? p.toLowerCase() : p;
  const b = fold ? r.toLowerCase() : r;
  return a === b || a.startsWith(b + "/");
}

export function resolveToolPath(
  input: string,
  root: string | null,
  openPaths: string[],
  activePath?: string | null,
): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const p = input.trim();
  if (root) {
    const rootNative = root.replace(/[\\/]+$/, "");
    const windowsRoot = isWindowsStyle(root);
    const fold = (s: string) => (windowsRoot ? s.toLowerCase() : s);
    const nRoot = normalizePath(root);
    // Comparison candidates in slash-folded space: the input as given, and
    // (for relative input) joined onto the root. Relative input that already
    // carries the root path must not be joined a second time, so `alone` is
    // checked first. Never return the synthetic form: emit the root verbatim
    // plus the suffix in the root's own separator style.
    const alone = normalizePath(p);
    const abs = isAbsoluteInput(p) ? alone : normalizePath(rootNative + "/" + p);
    for (const n of isAbsoluteInput(p) ? [alone] : [alone, abs]) {
      const a = fold(n);
      const b = fold(nRoot);
      if (a === b || a.startsWith(b + "/")) {
        const suffix = a === b ? "" : n.slice(nRoot.length).replace(/^\//, "");
        const sep = windowsRoot ? "\\" : "/";
        return suffix ? rootNative + sep + suffix.split("/").join(sep) : rootNative;
      }
    }
    if (activePath && fold(abs) === fold(normalizePath(activePath))) return activePath;
    return null;
  }
  const hit = openPaths.find((op) => op === p || normalizePath(op).endsWith(normalizePath(p)));
  return hit ?? null;
}
```

Then update the tool schemas in `toolDefs` (tools.ts:107-165) so the model knows the accepted forms:

- `read_file` description becomes:
  `"Read a file's full text. path may be project-relative or an absolute path under the project root (UNC and drive-letter forms accepted); the currently active file is reachable even when it lies outside the project; with no folder open, use an open file's path. Files larger than 120 KB are rejected - use edit_file with unique snippets instead."`
- The `path` parameter description of `read_file`, `edit_file`, and `write_file` becomes:
  `"File path: project-relative, absolute under the project root (UNC and drive-letter forms accepted), or the currently active file"`
- `list_files`, `edit_file`, `write_file`, `compile_typst` descriptions and all parameter names/required lists stay unchanged.

- [ ] **Step 4: Run the resolver tests to verify they pass**

Run: `npx vitest run src/__tests__/ai-tools.test.ts`
Expected: PASS (all new cases and all pre-existing cases).

- [ ] **Step 5: Run the full frontend suite**

Run: `npm test` and `npx tsc --noEmit`
Expected: PASS (ai-panel, ai-prompts, ai-runtime and the rest are unaffected - they use POSIX roots and the rootless path, both unchanged).

- [ ] **Step 6: Commit**

```bash
git add src/ai/tools.ts src/__tests__/ai-tools.test.ts
git commit -m "fix(ai): resolve tool paths as OS-native strings on UNC and drive-letter roots"
```

## Task 2: Verified saves - propagate the real save outcome to the tool result

**Files:**
- Modify: `src/ai/runtime.ts` (whole file, 27 lines: `RuntimeDeps.applyEdit` return type + `requestEdit`)
- Modify: `src/main.ts` (`doSave` lines 527-543, `applyFileEdit` lines 567-590)
- Modify: `src/ai/tools.ts` (`edit_file` result line 231, `write_file` result line 246)
- Test: `src/__tests__/ai-runtime.test.ts`, `src/__tests__/ai-tools.test.ts`
- Modify: `CHANGELOG.md` (new `[Unreleased]` → `Fixed` entries)

**Depends:** Task 1

**Interfaces:**
- Consumes: Task 1's `resolveToolPath` - the paths reaching `requestEdit`/`applyFileEdit` are now OS-native.
- Produces: `RuntimeDeps.applyEdit(edit): Promise<string | null>` - `null` = applied and saved, `string` = failure reason. `doSave(): Promise<string | null>` (same convention; callers that ignore the return are unaffected). `applyFileEdit(edit): Promise<string | null>`. `requestEdit` still returns `{ approved: boolean; error?: string }`: `{ approved: false }` (no error) uniquely means "user rejected the diff"; `{ approved: false, error }` means the apply or save failed.

**Repo facts for this task:** `src/ai/runtime.ts` gates every write through `showEditApproval`; only approved edits reach `deps.applyEdit` (= `applyFileEdit` in `src/main.ts`), which applies text through the tab system and calls `doSave()`. Today `doSave` swallows the `save_file` IPC failure (shows a dialog, returns void) and `applyFileEdit` returns `true` unconditionally - so `write_file` reports "file created" for a write that never landed (the phantom-buffer bug). The approval gate itself must not change (decision `2026-12-18-ai-review-gated-edits-decision.md`). `main.ts` is the UI module; no test harness exists for it - its changes are verified by the runtime/tools unit tests plus reviewer code review.

- [ ] **Step 1: Write the failing runtime test**

In `src/__tests__/ai-runtime.test.ts`, change the two mock defaults from `async () => true` to `async () => null` (line 9 `applyEdit: vi.fn(async () => true)` inside `deps`, and line 23 `const applyEdit = vi.fn(async () => true);`), then add this test inside the `describe("createToolRuntime")` block:

```typescript
  it("requestEdit reports the applyEdit failure reason", async () => {
    const rt = createToolRuntime({ ...deps, applyEdit: vi.fn(async () => "could not save the file: os error 3") });
    const r = await rt.requestEdit({ path: "/w/a.md", oldText: "x", newText: "y", isNewFile: false });
    expect(r).toEqual({ approved: false, error: "could not save the file: os error 3" });
  });
```

Run: `npx vitest run src/__tests__/ai-runtime.test.ts`
Expected: the new test FAILS (today any truthy return - including a string - is treated as success and yields `{ approved: true }`).

- [ ] **Step 2: Implement `src/ai/runtime.ts`**

Replace the file's content with:

```typescript
import { listDir, readFile } from "../fileio";
import { showEditApproval } from "./approval";
import type { ToolRuntime } from "./types";

export interface RuntimeDeps {
  applyEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<string | null>;
  compileProject(): Promise<{ errors: { message: string; line?: number | null; file?: string | null }[]; pages: number }>;
}

/** ToolRuntime wired to the editor: approval dialog gates every write; main.ts does the tab work. */
export function createToolRuntime(deps: RuntimeDeps): ToolRuntime {
  return {
    listDir,
    readFile,
    async requestEdit(edit) {
      const approved = await showEditApproval(edit);
      if (!approved) return { approved: false };
      try {
        const failure = await deps.applyEdit(edit); // null = applied and saved
        return failure === null ? { approved: true } : { approved: false, error: failure };
      } catch (e) {
        return { approved: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    compileTypstProject: deps.compileProject,
  };
}
```

Run: `npx vitest run src/__tests__/ai-runtime.test.ts`
Expected: PASS (all five tests, including the pre-existing ones - only the mock defaults changed).

- [ ] **Step 3: Write the failing tool-level tests**

In `src/__tests__/ai-tools.test.ts`, inside the existing `describe("executeTool")` block, add:

```typescript
  it("write_file reports an error result when the apply/save fails, without claiming rejection", async () => {
    const rt = fakeRuntime({
      readFile: vi.fn(async () => { throw new Error("no such file"); }),
      requestEdit: vi.fn(async () => ({ approved: false, error: "could not save the file: os error 3" })),
    });
    const r = await executeTool("write_file", { path: "new.md", content: "hi" }, rt, { root: "/w", openPaths: [] }, false);
    expect(r.isError).toBe(true);
    expect(r.content).toContain("os error 3");
    expect(r.content).not.toContain("rejected");
  });

  it("edit_file keeps reporting plain user rejection as rejection", async () => {
    const rt = fakeRuntime({
      readFile: vi.fn(async () => ({ text: "a\nb\n", encoding: "UTF-8", eol: "LF" })),
      requestEdit: vi.fn(async () => ({ approved: false })),
    });
    const rej = await executeTool("edit_file", { path: "x", old_text: "b", new_text: "B" }, rt, { root: "/w", openPaths: [] }, false);
    expect(rej.isError).toBe(true);
    expect(rej.content).toContain("rejected");
  });
```

Run: `npx vitest run src/__tests__/ai-tools.test.ts`
Expected: the first new test FAILS (current wording says "user rejected this write: …" for every unapproved result).

- [ ] **Step 4: Implement `applyFileEdit`/`doSave` in `src/main.ts` and the tool wording in `src/ai/tools.ts`**

In `src/main.ts`, replace `doSave` (lines 527-543) with:

```typescript
async function doSave(): Promise<string | null> {
  const t = activeTab();
  if (!t) return "no file is open"; // no note open (welcome state)
  if (!t.meta.path) {
    await doSaveAs();
    return null; // Save As is a manual-only flow; AI edits always carry a path
  }
  try {
    await saveFile(t.meta.path, getText(t.view), t.meta.encoding, t.meta.eol);
    t.meta.dirty = false;
    void refreshTitle();
    paintTabBar();
    scheduleSessionSave();
    return null;
  } catch (e) {
    showError(`Could not save file:\n${e}`);
    return `could not save the file: ${e instanceof Error ? e.message : String(e)}`;
  }
}
```

Replace `applyFileEdit` (lines 567-590) with:

```typescript
async function applyFileEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<string | null> {
  if (edit.isNewFile) {
    // RuntimeTab (not TabState): the tab's EditorView lives here.
    const rt = runtime.find((t) => t.meta.path === edit.path);
    if (rt) {
      switchToTab(rt.id);
      setText(rt.view, edit.newText); // programmatic annotation keeps this undo-able
    } else {
      appendAndActivate(createTab(edit.newText, { path: edit.path, encoding: "UTF-8", eol: "LF", dirty: true }));
    }
    return await doSave(); // null = saved, string = why not; the tab stays dirty on failure
  }
  const tab = await openPath(edit.path); // opens or focuses the tab
  if (!tab) return "could not open the file (an error was shown)";
  const cur = getText(tab.view);
  const i = cur.indexOf(edit.oldText);
  if (i === -1) return "file changed on disk: old_text no longer present";
  const next = cur.slice(0, i) + edit.newText + cur.slice(i + edit.oldText.length);
  setText(tab.view, next); // programmatic annotation keeps this undo-able
  return await doSave(); // save immediately so compile_typst reflects the edit
}
```

In `src/ai/tools.ts`, replace the `edit_file` result line (231):

```typescript
      const r = await runtime.requestEdit({ path: abs, oldText, newText, isNewFile: false });
      return r.approved
        ? { content: "edit applied and saved" }
        : err(r.error ? `edit not applied: ${r.error}` : "user rejected this edit");
```

and the `write_file` result line (246):

```typescript
      const r = await runtime.requestEdit({ path: abs, oldText: existing, newText: content, isNewFile });
      return r.approved
        ? { content: isNewFile ? "file created" : "file written" }
        : err(r.error ? `file not written: ${r.error}` : "user rejected this write");
```

Run: `npx vitest run src/__tests__/ai-tools.test.ts src/__tests__/ai-runtime.test.ts`
Expected: PASS.

- [ ] **Step 5: Update `CHANGELOG.md`**

Read `CHANGELOG.md`; it currently has no `[Unreleased]` section (the top section is `## [0.19.0] - 2026-12-31`). Insert a `## [Unreleased]` heading above `## [0.19.0]` if none exists by the time you edit, then add a `### Fixed` section beneath it (keep any existing entries) with:

```markdown
- AI file tools now work on Windows UNC and drive-letter project roots: `read_file`/`edit_file`/`write_file` pass OS-native paths to the backend instead of synthetic POSIX paths (previously every read failed with os error 3/123), and the absolute paths returned by `list_files` are accepted as-is.
- `write_file`/`edit_file` no longer report success when the underlying save fails: the save error is returned to the assistant and the file stays open as a dirty tab.
```

- [ ] **Step 6: Run the full verification suite**

Run: `npm test`, `npx tsc --noEmit`, and `cd src-tauri && cargo test`
Expected: all PASS. `tsc` catches the cross-file signature changes (Vitest does not type-check); the backend is untouched - the cargo run is a sanity check only.

- [ ] **Step 7: Commit**

```bash
git add src/ai/runtime.ts src/main.ts src/ai/tools.ts src/__tests__/ai-runtime.test.ts src/__tests__/ai-tools.test.ts CHANGELOG.md
git commit -m "fix(ai): surface failed saves as tool errors instead of phantom write success"
```
