# Implementation plan: Typst web-app parity (zoom, jump, decouple, line numbers, highlighting)

- **Spec:** `docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md`
- **Branch:** `feat/typst-webui-parity` (cut from `main` before Task 1)
- **Verification:** `npm test` (repo root) and `cd src-tauri && cargo test` after every task.
- **Versioning:** canonical source `src-tauri/tauri.conf.json` → `version`. Expected bump for this feature work: **MINOR (0.9.0 → 0.10.0)**, applied by the documenter at close-out (sync `package.json` + `src-tauri/Cargo.toml`); tag/release stays user-invoked.
- **Commits:** one Conventional Commit per task at its boundary (AGENTS.md carve-out).
- **Waves:** `{Task 1, Task 3}` → `{Task 2}` → `{Task 4}` → `{Task 5}` → `{Task 6}`. The chain is forced by shared files (`preview.ts`, `styles.css`, `main.ts`) and the IPC contract.

Task heading convention: `### Task N: title`, executors read only their own task block plus the spec.

---

### Task 1: Rust jump backend, typst-ide, preview cache, two commands, page metadata

**Files:**
- Modify: `src-tauri/Cargo.toml` (add `typst-ide`)
- Modify: `src-tauri/src/typst_compile.rs` (cache, gen, page sizes, jump commands, tests; refactor `compile_typst` internals into `compile_impl`)
- Modify: `src-tauri/src/main.rs` (manage cache + register commands)
- Test: `src-tauri/src/typst_compile.rs` (inline `#[cfg(test)]`)

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks. Existing `compile_typst(text, path, root, overrides)` pipeline and `SingleFileWorld` in `typst_compile.rs`; `format_diag`'s FileId→file-string resolution.
- Produces (wire contract, verbatim serde field names, later tasks code against exactly these):
  - `TypstResult { pages: Vec<String>, errors: Vec<TypstError>, gen: u64, page_sizes: Vec<PageSize> }`, `PageSize { width: f64, height: f64 }` (typst pt units)
  - Tauri command `typst_jump_from_click(gen: u64, page: usize, x: f64, y: f64) -> Option<JumpTarget>`; `JumpTarget { file: Option<String>, byte: usize }` (`file: null` = main entry / active tab)
  - Tauri command `typst_jump_from_cursor(gen: u64, byte: usize) -> Vec<PagePoint>`; `PagePoint { page: usize /*1-based*/, x: f64, y: f64 }`
  - Rust-internal `compile_impl(cache: &PreviewCache, text, path, root, overrides) -> TypstResult` and `jump_from_click_impl / jump_from_cursor_impl` (plain fns, testable without Tauri)

- [ ] **Step 1: Add the dependency**

`src-tauri/Cargo.toml`, in the typst dependency block next to `typst = "0.15.1"`:

```toml
typst-ide = "0.15.1"
```

- [ ] **Step 2: Write the failing tests**

In `typst_compile.rs`, inside the existing `#[cfg(test)] mod tests` (currently lines 345–582), add (adjust imports as the file's existing style dictates; existing tests show how project-root compilations are set up, mirror them for the import test):

```rust
fn compile_for_test(cache: &PreviewCache, text: &str) -> TypstResult {
    compile_impl(cache, text.to_string(), None, None, HashMap::new()).unwrap()
}

#[test]
fn jump_cursor_then_click_round_trips() {
    let cache = PreviewCache::default();
    let text = "Hello _world_ end";
    let result = compile_for_test(&cache, text);
    assert!(result.errors.is_empty(), "{:?}", result.errors);
    assert_eq!(result.page_sizes.len(), 1);
    assert!(result.page_sizes[0].width > 500.0 && result.page_sizes[0].width < 700.0); // A4 pt

    let byte = text.find("world").unwrap();
    let pts = jump_from_cursor_impl(&cache, result.gen, byte);
    assert!(!pts.is_empty());
    assert_eq!(pts[0].page, 1);
    assert!(pts[0].y > 0.0);

    let target = jump_from_click_impl(&cache, result.gen, pts[0].page, pts[0].x, pts[0].y)
        .expect("click at the cursor's rendered position resolves");
    assert!(target.file.is_none(), "main file -> None");
    assert!(
        target.byte >= byte && target.byte < byte + "world".len(),
        "byte {} within world range",
        target.byte
    );
}

#[test]
fn jump_stale_gen_is_noop() {
    let cache = PreviewCache::default();
    let result = compile_for_test(&cache, "Hello");
    assert!(jump_from_click_impl(&cache, result.gen + 999, 1, 100.0, 100.0).is_none());
    assert!(jump_from_cursor_impl(&cache, result.gen + 999, 0).is_empty());
}

#[test]
fn jump_cursor_on_second_page() {
    let cache = PreviewCache::default();
    let text = "First\n#pagebreak()\nSecond";
    let result = compile_for_test(&cache, text);
    assert_eq!(result.page_sizes.len(), 2);
    let byte = text.find("Second").unwrap();
    let pts = jump_from_cursor_impl(&cache, result.gen, byte);
    assert!(!pts.is_empty());
    assert_eq!(pts[0].page, 2);
}

#[test]
fn jump_click_in_imported_file() {
    // Mirror the existing multi-file project test setup in this module:
    // a temp root with main.typ containing `#include "child.typ"` and child.typ = "importedword".
    // Build the cache via compile_impl with Some(main path) + Some(root).
    let cache = PreviewCache::default();
    // ...existing project-setup helpers from the multi-file test...
    let result = /* compile_impl project as existing tests do */;
    assert!(result.errors.is_empty());

    // Construct child.typ's FileId the same way the world builder does
    // (same root + VirtualPath::new("child.typ")), fetch its Source via the
    // cached world, then let typst_ide find a rendered position for the word:
    let byte = "importedword".len() / 2;
    let cached = cache.peek_for_test().unwrap();
    let child_id = /* FileId for child.typ, built like the world builder does */;
    let child_source = cached.world.source(child_id).unwrap();
    let pts = typst_ide::jump_from_cursor(&cached.doc, &child_source, byte);
    assert!(!pts.is_empty());

    let target = jump_from_click_impl(&cache, result.gen, pts[0].page.get(), pts[0].point.x.to_pt(), pts[0].point.y.to_pt())
        .expect("click resolves inside import");
    assert!(target.file.unwrap().ends_with("child.typ"));
}
```

Note: the exact `typst_ide` call/arg shapes above follow the research for v0.15.1 (`jump_from_click(world, &doc, &PagedPosition)`, `jump_from_cursor(&doc, &source, cursor)`, `Jump::{File, Url, Position}`, `PagedPosition { page: NonZeroUsize, point }`). **Verify signatures against docs.rs for typst-ide 0.15.1 while implementing and adjust arg/reference shapes if they differ, the behavioral contract is fixed by these tests.**

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd src-tauri && cargo test`
Expected: compile errors, `PreviewCache`, `compile_impl`, `jump_from_click_impl`, `jump_from_cursor_impl`, `page_sizes`, `gen` do not exist yet.

- [ ] **Step 4: Implement**

In `typst_compile.rs`:

```rust
use std::sync::Mutex;
use typst::WorldExt; // already imported for format_diag; keep

#[derive(Debug, Clone, Serialize)]
pub struct PageSize {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct JumpTarget {
    pub file: Option<String>, // None = main entry (the active tab)
    pub byte: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct PagePoint {
    pub page: usize, // 1-based
    pub x: f64,
    pub y: f64,
}

#[derive(Default)]
pub struct PreviewCache {
    inner: Mutex<Option<CachedCompile>>,
}

struct CachedCompile {
    gen: u64,
    world: SingleFileWorld,
    doc: typst_layout::PagedDocument,
}

impl PreviewCache {
    /// Store the latest successful compile; returns its generation.
    fn store(&self, world: SingleFileWorld, doc: typst_layout::PagedDocument) -> u64 {
        let mut guard = self.inner.lock().expect("preview cache poisoned");
        let gen = guard.as_ref().map_or(1, |c| c.gen + 1);
        *guard = Some(CachedCompile { gen, world, doc });
        gen
    }

    #[cfg(test)]
    fn peek_for_test(&self) -> std::sync::MutexGuard<'_, Option<CachedCompile>> {
        self.inner.lock().expect("preview cache poisoned")
    }
}

pub fn jump_from_click_impl(
    cache: &PreviewCache,
    gen: u64,
    page: usize,
    x: f64,
    y: f64,
) -> Option<JumpTarget> {
    let guard = cache.inner.lock().ok()?;
    let cached = guard.as_ref()?;
    if cached.gen != gen {
        return None;
    }
    let pos = typst_ide::PagedPosition {
        page: std::num::NonZeroUsize::new(page)?,
        point: typst::geom::Point::new(typst::geom::Abs::pt(x), typst::geom::Abs::pt(y)),
    };
    match typst_ide::jump_from_click(&cached.world, &cached.doc, &pos)? {
        typst_ide::Jump::File(id, byte) => {
            // file: None when the click maps into the main entry; otherwise the
            // import's vpath, resolved the same way format_diag resolves error files.
            let file = if id == cached.world.main() {
                None
            } else {
                Some(/* vpath string for `id`, reusing format_diag's FileId->string logic */)
            };
            Some(JumpTarget { file, byte })
        }
        _ => None, // Jump::Url / Jump::Position: no-op in v1
    }
}

pub fn jump_from_cursor_impl(cache: &PreviewCache, gen: u64, byte: usize) -> Vec<PagePoint> {
    let Ok(guard) = cache.inner.lock() else { return vec![] };
    let Some(cached) = guard.as_ref() else { return vec![] };
    if cached.gen != gen {
        return vec![];
    }
    let Ok(source) = cached.world.source(cached.world.main()) else { return vec![] };
    typst_ide::jump_from_cursor(&cached.doc, &source, byte)
        .into_iter()
        .map(|p| PagePoint {
            page: p.page.get(),
            x: p.point.x.to_pt(),
            y: p.point.y.to_pt(),
        })
        .collect()
}
```

Refactor the compile path: move the body of `compile_typst` into

```rust
pub fn compile_impl(
    cache: &PreviewCache,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String>
```

with these changes vs. today's body (recon anchors: world built at 265–283, compile + svg at 294–317, `TypstResult` at 43–54):

- While rendering per-page SVGs, also collect `page_sizes.push(PageSize { width: page.frame.width().to_pt(), height: page.frame.height().to_pt() })`.
- After the SVG loop, on the success path only: `let gen = cache.store(world, document);` (render SVGs first while `document` is borrowed, then move both into the cache).
- Return `TypstResult { pages, errors, gen, page_sizes }`. On the error path: `gen: 0, page_sizes: vec![]` (frontend ignores error results for jumping; the cache keeps the last good compile).

Then the command becomes a thin wrapper:

```rust
#[tauri::command(async)]
pub fn compile_typst(
    state: tauri::State<'_, PreviewCache>,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    compile_impl(&state, text, path, root, overrides)
}

#[tauri::command(async)]
pub fn typst_jump_from_click(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    page: usize,
    x: f64,
    y: f64,
) -> Result<Option<JumpTarget>, String> {
    Ok(jump_from_click_impl(&state, gen, page, x, y))
}

#[tauri::command(async)]
pub fn typst_jump_from_cursor(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    byte: usize,
) -> Result<Vec<PagePoint>, String> {
    Ok(jump_from_cursor_impl(&state, gen, byte))
}
```

Add `#[derive(Serialize)]`-compatible `Default` for `PreviewCache` (shown above via `#[derive(Default)]`, `Mutex<Option<…>>` defaults to `None`). `tauri::State` requires `T: Send + Sync + 'static` regardless of whether commands are async or sync, assert it cheaply and early, right after the struct definitions, so a violation is a compile error within minutes instead of a mid-task surprise:

```rust
#[allow(dead_code)]
fn _assert_preview_cache_is_send_sync() {
    fn is_send_sync<T: Send + Sync>() {}
    is_send_sync::<PreviewCache>();
}
```

If that assertion fails, **stop and escalate**, the fallback (a dedicated compile thread feeding the cache through a channel) is a redesign, not an attribute change.

In `src-tauri/src/main.rs`: add `.manage(typst_compile::PreviewCache::default())` to the `tauri::Builder` chain, and extend `generate_handler![…]` (currently lines 32–38) with `typst_compile::typst_jump_from_click, typst_compile::typst_jump_from_cursor`.

Update the ~10 existing test call sites in the `tests` module that call `compile_typst(...)` directly to call `compile_impl(&PreviewCache::default(), ...)` instead.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd src-tauri && cargo test`
Expected: all tests pass, including the 4 new jump tests. `cargo build` produces no warnings about unused imports.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/typst_compile.rs src-tauri/src/main.rs
git commit -m "feat(typst): jump-from-click and jump-from-cursor commands with cached document"
```

---

### Task 2: Frontend IPC wrappers and UTF-8 offset helpers

**Files:**
- Modify: `src/fileio.ts` (extend `TypstResult` mirror, add wrappers/types)
- Create: `src/textpos.ts`
- Test: `src/__tests__/textpos.test.ts` (new), `src/__tests__/typst-preview.test.ts` (update fixtures)

**Depends:** Task 1

**Interfaces:**
- Consumes: Task 1's wire contract, command names `typst_jump_from_click` / `typst_jump_from_cursor`, payload field names `gen`, `page_sizes`, `JumpTarget { file, byte }`, `PagePoint { page, x, y }`.
- Produces (used by Tasks 4–5): `typstJumpFromClick(gen: number, page: number, x: number, y: number): Promise<JumpTarget | null>`, `typstJumpFromCursor(gen: number, byte: number): Promise<PagePoint[]>`, `interface JumpTarget { file: string | null; byte: number }`, `interface PagePoint { page: number; x: number; y: number }`, `interface PageSize { width: number; height: number }`, `TypstResult` extended with `gen: number; page_sizes: PageSize[]`, and `posToUtf8(text: string, pos: number): number` / `utf8ToPos(text: string, byte: number): number`.

- [ ] **Step 1: Write the failing tests**

`src/__tests__/textpos.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { posToUtf8, utf8ToPos } from "../textpos";

describe("textpos", () => {
  it("round-trips ascii", () => {
    const s = "hello world";
    expect(posToUtf8(s, 6)).toBe(6);
    expect(utf8ToPos(s, 6)).toBe(6);
  });
  it("round-trips latin-1 accents", () => {
    const s = "héllo";
    expect(posToUtf8(s, 2)).toBe(3); // é is 2 bytes
    expect(utf8ToPos(s, 3)).toBe(2);
  });
  it("round-trips CJK", () => {
    const s = "a你b";
    expect(posToUtf8(s, 2)).toBe(4); // 你 is 3 bytes
    expect(utf8ToPos(s, 4)).toBe(2);
  });
  it("round-trips emoji (surrogate pair, 4 bytes)", () => {
    const s = "a😀b";
    expect(posToUtf8(s, 3)).toBe(5);
    expect(utf8ToPos(s, 5)).toBe(3);
  });
  it("byte inside a surrogate pair lands on pair start", () => {
    expect(utf8ToPos("😀", 2)).toBe(0);
    expect(utf8ToPos("a😀", 3)).toBe(1);
  });
  it("clamps past end", () => {
    expect(utf8ToPos("abc", 99)).toBe(3);
    expect(posToUtf8("abc", 99)).toBe(3);
  });
  it("empty string", () => {
    expect(posToUtf8("", 0)).toBe(0);
    expect(utf8ToPos("", 0)).toBe(0);
  });
});
```

Also update every `TypstResult` literal in `src/__tests__/typst-preview.test.ts` (and any other test file constructing one, grep `__tests__` for `pages:`) to carry `gen: 1, page_sizes: [{ width: 595, height: 842 }]` so fixtures keep compiling against the new type.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL, module `../textpos` not found; `TypstResult` fixture type errors.

- [ ] **Step 3: Implement**

`src/textpos.ts`:

```ts
/**
 * Byte-offset conversion between CodeMirror (UTF-16 code units) and the
 * Rust/typst world (UTF-8 bytes). The editor buffers are LF-normalized
 * and travel verbatim to compile_typst, so UTF-8 offsets are stable ids
 * for source positions on both sides of the IPC boundary.
 */

/** CodeMirror offset (UTF-16 code units) -> UTF-8 byte offset. */
export function posToUtf8(text: string, pos: number): number {
  return new TextEncoder().encode(text.slice(0, Math.min(pos, text.length))).length;
}

/** UTF-8 byte offset -> CodeMirror offset (UTF-16 code units), clamped. */
export function utf8ToPos(text: string, byte: number): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    if (bytes >= byte) return i;
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        if (bytes + 4 > byte) return i; // lands inside the pair: pair start
        bytes += 4;
        i++;
        continue;
      }
    }
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
  }
  return text.length;
}
```

`src/fileio.ts`, next to the existing `TypstResult`/`TypstError` interfaces (currently lines 27–45):

```ts
export interface PageSize {
  width: number; // typst pt
  height: number; // typst pt
}

export interface JumpTarget {
  file: string | null; // null = main entry (active tab)
  byte: number; // UTF-8 byte offset
}

export interface PagePoint {
  page: number; // 1-based
  x: number; // typst pt
  y: number; // typst pt
}

export interface TypstResult {
  pages: string[];
  errors: TypstError[];
  gen: number;
  page_sizes: PageSize[];
}

export function typstJumpFromClick(
  gen: number,
  page: number,
  x: number,
  y: number,
): Promise<JumpTarget | null> {
  return invoke<JumpTarget | null>("typst_jump_from_click", { gen, page, x, y });
}

export function typstJumpFromCursor(gen: number, byte: number): Promise<PagePoint[]> {
  return invoke<PagePoint[]>("typst_jump_from_cursor", { gen, byte });
}
```

(Keep the existing `compileTypst` wrapper unchanged; only extend the `TypstResult` interface it returns.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all files pass, including the 7 new textpos tests.

- [ ] **Step 5: Commit**

```bash
git add src/fileio.ts src/textpos.ts src/__tests__/textpos.test.ts src/__tests__/typst-preview.test.ts
git commit -m "feat(ipc): typst jump wrappers and utf8 offset helpers"
```

---

### Task 3: Editor, line numbers, typst + markdown languages, highlight palette

**Files:**
- Modify: `package.json` (deps: `codemirror-lang-typst`, `@codemirror/lang-markdown`, `@codemirror/language`, `@lezer/highlight`)
- Modify: `src/editor.ts` (lineNumbers + language compartment; `createEditor` gains a kind parameter)
- Create: `src/highlight.ts`
- Modify: `src/main.ts` (pass kind at tab creation; reconfigure language where the preview kind is recomputed)
- Modify: `src/styles.css` (token CSS vars light/dark, gutter styling)
- Verify: `src/__tests__/editor.test.ts` (no change expected, the defaulted `kind` parameter keeps its `createEditor` call sites compiling; listed because they pin the signature)
- Test: `src/__tests__/editor-language.test.ts` (new)

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks. `createEditor`'s current signature and `wrapCompartment` pattern in `src/editor.ts:1-53`; the doc-kind values used around `main.ts:246-256` (`applyPreviewMode`).
- Produces: `languageExtension(kind: "markdown" | "typst" | "csv" | "none"): Extension` and `setLanguage(view: EditorView, kind): void` exported from `src/editor.ts`; `highlightStyle` exported from `src/highlight.ts`; `createEditor` now takes the doc kind and installs `lineNumbers()`; CSS variables `--tok-keyword`, `--tok-string`, `--tok-number`, `--tok-function`, `--tok-interpolated`, `--tok-escape`, `--tok-comment`, `--tok-mono` defined in `styles.css` for `:root` and `[data-theme="dark"]` (the fixed color contract between `highlight.ts` and `styles.css`).

- [ ] **Step 1: Install dependencies**

```bash
npm install codemirror-lang-typst @codemirror/lang-markdown @codemirror/language @lezer/highlight
```

Check `codemirror-lang-typst`'s package exports: the plan uses the `/lezer` subpath (`typst_lezer`, WASM-free). Note: v0.6.0 does **not** export a `codeLanguages` resolver, use plain `markdown()` with no `codeLanguages`. If the exported grammar name differs from `typst_lezer`, import whatever provides the Lezer grammar and keep the local wrapper names below unchanged.

- [ ] **Step 2: Write the failing tests**

`src/__tests__/editor-language.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { languageExtension, createEditor } from "../editor";

describe("languageExtension", () => {
  it("installs a parser for typst documents", () => {
    const state = EditorState.create({ doc: "= Heading\n// note", extensions: languageExtension("typ") });
    expect(syntaxTree(state).firstChild).not.toBeNull();
  });
  it("installs a parser for markdown documents", () => {
    const state = EditorState.create({ doc: "# Title\n**bold**", extensions: languageExtension("md") });
    expect(syntaxTree(state).firstChild).not.toBeNull();
  });
  it("plain kinds get no parser", () => {
    const state = EditorState.create({ doc: "= Heading", extensions: languageExtension("csv") });
    expect(syntaxTree(state).firstChild).toBeNull();
  });
});

describe("editor gutters", () => {
  it("createEditor installs line numbers", () => {
    const view = createEditor(document.body, () => {}, () => {}, false, "typ");
    expect(view.dom.querySelector(".cm-lineNumbers")).not.toBeNull();
    view.destroy();
    document.body.innerHTML = "";
  });
});
```

(The syntaxTree assertions are the real coverage: a grammar yields a non-trivial tree; without a language the tree is a single opaque node.)

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL, `languageExtension` is not exported from `../editor`.

- [ ] **Step 4: Implement**

`src/highlight.ts`:

```ts
import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

/**
 * One HighlightStyle for typst + markdown, colors via CSS variables so the
 * existing [data-theme="dark"] switch themes it without reconfiguration.
 * Light palette = typst.app (authoritative); dark palette = derived
 * (typst.app's dark values are closed-source). Values live in styles.css.
 * Headings/strong/emphasis are weight/italic only, typst.app style.
 */
export const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: "var(--tok-keyword)" },
  { tag: t.string, color: "var(--tok-string)" },
  { tag: t.number, color: "var(--tok-number)" },
  { tag: [t.variableName, t.link], color: "var(--tok-function)" },
  { tag: [t.escape, t.labelName, t.url], color: "var(--tok-escape)" },
  { tag: t.comment, color: "var(--tok-comment)" },
  { tag: t.monospace, color: "var(--tok-mono)" },
  // typst package custom tags, if exported (math delimiter, list marker,
  // interpolation). Map them to the spec's vars; adjust to actual exports:
  //   math delimiter -> var(--tok-string)
  //   list marker    -> var(--tok-interpolated)
  //   interpolated   -> var(--tok-interpolated)
  // weight-only styling, typst.app-like:
  { tag: [t.heading, t.strong], fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
]);
```

`src/editor.ts`, add imports and the language compartment (mirroring `wrapCompartment` at line 6 and `setWrap` at 49–53):

```ts
import { lineNumbers } from "@codemirror/view";
import { syntaxHighlighting, LanguageSupport } from "@codemirror/language";
import { typst_lezer } from "codemirror-lang-typst/lezer";
import { markdown } from "@codemirror/lang-markdown";
import { highlightStyle } from "./highlight";

/**
 * Bare typst grammar without the package's default support bundle
 * (folding/indent/lint + its own HighlightStyle). If `typst_lezer()` hands
 * back a LanguageSupport, use just its language; otherwise ship the whole
 * bundle, our CSS-var HighlightStyle still wins because it comes later in
 * the extension array (CM6: later extensions override earlier ones).
 */
function typstLanguage(): Extension {
  const support = typst_lezer();
  return support instanceof LanguageSupport ? support.language : support;
}

const langCompartment = new Compartment();

export type DocKind = "md" | "typ" | "csv" | "none"; // matches the preview kinds; main.ts maps null/absent -> "none"

export function languageExtension(kind: DocKind): Extension {
  switch (kind) {
    case "typ":
      return [typstLanguage(), syntaxHighlighting(highlightStyle)];
    case "md":
      return [markdown(), syntaxHighlighting(highlightStyle)];
    default:
      return [];
  }
}

export function setLanguage(view: EditorView, kind: DocKind): void {
  view.dispatch({ effects: langCompartment.reconfigure(languageExtension(kind)) });
}
```

In `createEditor` (lines 11–47): the real signature is `(parent, onDocChanged, onCursor, initialWrap)`, add a trailing `kind: DocKind = "none"` parameter (the default keeps the existing call sites in `editor.test.ts` compiling); insert `lineNumbers()` and `langCompartment.of(languageExtension(kind))` into the extension list (items 1–6 from recon stay unchanged). Reuse the preview kind values already computed around `main.ts:246-256` (`"md" | "typ" | "csv"` or null): map null/absent → `"none"` when passing the argument.

In `src/main.ts`: pass the doc kind when `createTab` builds its `EditorView` (the kind is already computed for `applyPreviewMode`), and call `setLanguage(view, kind)` at the point where `applyPreviewMode` recomputes the kind (covers extension changes on save-as / tab switch).

`src/styles.css`, append (light values are the typst.app table from the spec; keep the file's existing section organization and dark-override placement near `[data-theme="dark"] .cm-editor …` at 324–330):

```css
:root {
  --tok-keyword: #d73948;
  --tok-string: #198810;
  --tok-number: #b60157;
  --tok-function: #4b69c6;
  --tok-interpolated: #8b41b1;
  --tok-escape: #1d6c76;
  --tok-comment: #74747c;
  --tok-mono: #6b6b6f;
}

[data-theme="dark"] {
  --tok-keyword: #ef7079;
  --tok-string: #57c785;
  --tok-number: #e695c1;
  --tok-function: #85a3f5;
  --tok-interpolated: #b98ae0;
  --tok-escape: #58c5d1;
  --tok-comment: #8f8f99;
  --tok-mono: #9a9aa0;
}

#editor .cm-gutters {
  border: none;
  border-right: 1px solid #e6e6e9;
  background-color: #fafafa;
  color: #9a9aa0;
}

[data-theme="dark"] #editor .cm-gutters {
  border-right: 1px solid #33333a;
  background-color: #232327;
  color: #5c5c64;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all pass, including the new `editor-language.test.ts`.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/editor.ts src/highlight.ts src/main.ts src/styles.css src/__tests__/editor-language.test.ts
git commit -m "feat(editor): line numbers and typst/markdown syntax highlighting"
```

---

### Task 4: Typst preview zoom, fit-width default, corner controls, persistence

**Files:**
- Modify: `src/settings.ts` (add `previewZoom`)
- Modify: `src/preview.ts` (`.typst-doc` wrapper, zoom state, wheel handler, corner controls, ResizeObserver)
- Modify: `src/styles.css` (pages wrapper, page look, zoom bar, flex column pane)
- Test: `src/__tests__/settings.test.ts` (extend the **existing** file, it already has settings tests), `src/__tests__/preview-zoom.test.ts` (new), plus any existing test whose selector assumed `.typst-page` as a direct child of `#preview` (grep `__tests__` for `typst-page` and `preview`)

**Depends:** Task 2 (uses the extended `TypstResult` type), Task 3 (shares `styles.css`)

**Interfaces:**
- Consumes: `TypstResult.page_sizes` from Task 2; `loadSettings`/`saveSettings` from `src/settings.ts`.
- Produces: `settings.previewZoom: number` (0 = fit width, else 10–500 percent, persisted); `applyTypstResult` now renders `<div class="typst-doc"><div class="typst-page">svg</div>…</div>` and appends a `.typst-zoom` control bar as the last child of `#preview`; `initPreviewZoom()` exported from `preview.ts` for `main.ts` to wire; exported pure helpers `computeFitScale(paneWidth: number, pageSizes: { width: number }[]): number` and `clampZoomPercent(z: number): number`; zoom applied as CSS `zoom` on `.typst-doc`.

- [ ] **Step 1: Write the failing tests**

`src/__tests__/settings.test.ts`, the existing file is pure `parseSettings(json-string)` tests (it runs in the node environment; no localStorage). Match that style: add this describe block using `parseSettings` (add it to the existing import from `../settings`):

```ts
describe("previewZoom setting", () => {
  it("defaults to 0 (fit width)", () => {
    expect(parseSettings("{}").previewZoom).toBe(0);
  });
  it("accepts explicit values", () => {
    expect(parseSettings('{"previewZoom":130}').previewZoom).toBe(130);
  });
  it("clamps out-of-range values", () => {
    expect(parseSettings('{"previewZoom":9999}').previewZoom).toBe(500);
    expect(parseSettings('{"previewZoom":1}').previewZoom).toBe(10);
  });
  it("rejects non-numeric values", () => {
    expect(parseSettings('{"previewZoom":"130"}').previewZoom).toBe(0);
  });
});
```

`src/__tests__/preview-zoom.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { computeFitScale, clampZoomPercent } from "../preview";

describe("computeFitScale", () => {
  it("fits the widest page into the pane minus 32px padding", () => {
    const pages = [{ width: 595.28 }, { width: 595.28 }];
    expect(computeFitScale(800, pages)).toBeCloseTo(((800 - 32) / (595.28 * (96 / 72))) * 100, 1);
  });
  it("clamps to the 10..500 percent range", () => {
    expect(computeFitScale(40, [{ width: 595.28 }])).toBe(10);
    expect(computeFitScale(10000, [{ width: 100 }])).toBe(500);
  });
  it("returns 100 for empty page lists", () => {
    expect(computeFitScale(800, [])).toBe(100);
  });
});

describe("clampZoomPercent", () => {
  it("clamps into 10..500", () => {
    expect(clampZoomPercent(5)).toBe(10);
    expect(clampZoomPercent(732)).toBe(500);
    expect(clampZoomPercent(130)).toBe(130);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL, `previewZoom` missing from settings; `computeFitScale`/`clampZoomPercent` not exported.

- [ ] **Step 3: Implement**

`src/settings.ts`, extend the interface (lines 1–7), defaults (9–15), and `parseSettings` (27–43):

```ts
export interface Settings {
  wrap: boolean;
  zoom: number;
  previewZoom: number; // 0 = fit width; else 10..500 percent
  fontFamily: string;
  fontSize: number;
  theme: "light" | "dark";
}

function clampPreviewZoom(z: unknown): number {
  const n = typeof z === "number" && Number.isFinite(z) ? z : 0;
  if (n === 0) return 0;
  return Math.min(500, Math.max(10, Math.round(n)));
}
```

Add `previewZoom: clampPreviewZoom(raw.previewZoom)` wherever `parseSettings` copies fields, and `previewZoom: 0` to the defaults object.

`src/preview.ts`, add the zoom module (recon anchors: `pane()` at 18–20, `applyTypstResult` at 148–155):

```ts
import { loadSettings, saveSettings } from "./settings";
import { PageSize, TypstResult } from "./fileio";

const PT_TO_PX = 96 / 72;
let previewZoom: number; // 0 = fit
let lastRender: { gen: number; pageSizes: PageSize[] } | null = null; // gen used by Task 5
let zoomBarEl: HTMLElement | null = null;

export function clampZoomPercent(z: number): number {
  return Math.min(500, Math.max(10, Math.round(z)));
}

export function computeFitScale(paneWidth: number, pageSizes: { width: number }[]): number {
  if (!pageSizes.length || paneWidth <= 32) return 100;
  const maxPx = Math.max(...pageSizes.map((p) => p.width)) * PT_TO_PX;
  return clampZoomPercent(((paneWidth - 32) / maxPx) * 100);
}

function effectiveZoomPercent(): number {
  if (previewZoom !== 0) return previewZoom;
  const pane = paneEl();
  return pane ? computeFitScale(pane.clientWidth, lastRender?.pageSizes ?? []) : 100;
}

function applyZoom(docEl: HTMLElement): void {
  docEl.style.zoom = String(effectiveZoomPercent() / 100);
}

function persistPreviewZoom(z: number): void {
  const s = loadSettings(); // read-modify-write; fresh parse avoids clobbering
  s.previewZoom = z;
  saveSettings(s);
}

function setPreviewZoom(z: number): void {
  previewZoom = clampZoomPercent(z);
  persistPreviewZoom(previewZoom);
  refreshZoomUI();
}

function nudgePreviewZoom(delta: number): void {
  setPreviewZoom(effectiveZoomPercent() + delta);
}

function onPreviewWheel(e: WheelEvent): void {
  if (!e.ctrlKey) return;
  e.preventDefault();
  nudgePreviewZoom(e.deltaY < 0 ? 10 : -10);
}

function zoomLabel(): string {
  return previewZoom === 0 ? "Fit" : `${previewZoom}%`;
}

function buildZoomBar(): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "typst-zoom";
  const mk = (text: string, onClick: () => void, cls = "") => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.className = cls;
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return b;
  };
  const label = document.createElement("span");
  label.className = "typst-zoom-label";
  bar.append(
    mk("−", () => nudgePreviewZoom(-10)),
    label,
    mk("+", () => nudgePreviewZoom(10)),
    mk("Fit", () => setPreviewZoom(0)),
  );
  return bar;
}

function ensureZoomBar(pane: HTMLElement): HTMLElement {
  if (zoomBarEl && zoomBarEl.isConnected) return zoomBarEl;
  zoomBarEl = buildZoomBar();
  pane.appendChild(zoomBarEl);
  refreshZoomUI();
  return zoomBarEl;
}

function refreshZoomUI(): void {
  const label = zoomBarEl?.querySelector<HTMLElement>(".typst-zoom-label");
  if (label) label.textContent = zoomLabel();
  const docEl = paneEl()?.querySelector<HTMLElement>(".typst-doc");
  if (docEl) applyZoom(docEl);
}

let resizeObserver: ResizeObserver | null = null;

export function initPreviewZoom(): void {
  const pane = paneEl();
  if (!pane) return;
  previewZoom = loadSettings().previewZoom;
  pane.addEventListener("wheel", onPreviewWheel, { capture: true, passive: false });
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (previewZoom === 0) refreshZoomUI();
    });
    resizeObserver.observe(pane);
  }
  // no separate window-resize listener: the ResizeObserver on the pane covers
  // window resizes and splitter drags, and re-fitting an unchanged pane is a no-op
}
```

Rework `applyTypstResult` (148–155), **keep the existing error branch exactly as-is** (sticky error bar, last-good pane preserved; choice 2026-11-09). All new lines are on the success path only; error results carry `gen: 0` / empty `page_sizes` and must never reach `lastRender`:

```ts
function applyTypstResult(result: TypstResult) {
  const pane = paneEl();
  if (!pane) return;
  if (result.errors.length > 0) {
    /* existing error-bar + last-good-pane handling, unchanged (preview.ts ~148-155) */
    return;
  }
  pane.classList.add("typst-preview"); // scopes the flex layout to typst renders only
  pane.innerHTML = `<div class="typst-doc">${result.pages
    .map((svg) => `<div class="typst-page">${svg}</div>`)
    .join("")}</div>`;
  lastRender = { gen: result.gen, pageSizes: result.page_sizes };
  ensureZoomBar(pane);
  refreshZoomUI();
}
```

In `renderPreviewNow`'s markdown/csv branch (wherever it writes into the pane), add `pane().classList.remove("typst-preview")` so markdown/CSV renders keep the pane's normal block layout.

Wire `initPreviewZoom()` once from `src/main.ts` at startup (next to where other preview init happens). Grep `src/__tests__` for selectors like `#preview > .typst-page` or direct-child assumptions and relax them to descendant form (`#preview .typst-page`), the DOM now nests pages under `.typst-doc`.

`src/styles.css`, append:

```css
#preview.typst-preview {
  display: flex;
  flex-direction: column;
}

.typst-doc {
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 16px 0;
}

.typst-page {
  position: relative; /* anchors the jump marker (Task 5) */
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
}

[data-theme="dark"] .typst-page {
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

.typst-zoom {
  position: sticky;
  bottom: 12px;
  margin-left: auto;
  margin-top: auto;
  width: max-content;
  display: flex;
  gap: 2px;
  padding: 4px;
  background: #ffffff;
  border: 1px solid #d9d9de;
  border-radius: 6px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
}

[data-theme="dark"] .typst-zoom {
  background: #232327;
  border-color: #33333a;
}

.typst-zoom button {
  border: none;
  background: transparent;
  border-radius: 4px;
  padding: 2px 8px;
  cursor: pointer;
  font: inherit;
}

.typst-zoom button:hover {
  background: #efeff2;
}

[data-theme="dark"] .typst-zoom button:hover {
  background: #33333a;
}

.typst-zoom-label {
  min-width: 3.5em;
  text-align: center;
  align-self: center;
  font-size: 0.85em;
  opacity: 0.8;
}
```

(If `#preview` already carries conflicting layout rules in `styles.css`, merge rather than duplicate; the flex column + `margin-top: auto` on the bar is what pins it bottom-right even for short documents. The sticky error bar keeps working as the first flex child with its existing `-16px` margins.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all pass, new settings/zoom tests green, existing preview/error-bar/image tests still green (after any direct-child selector fix).

- [ ] **Step 5: Commit**

```bash
git add src/settings.ts src/preview.ts src/main.ts src/styles.css src/__tests__/settings.test.ts src/__tests__/preview-zoom.test.ts
git commit -m "feat(preview): independent typst preview zoom with fit-width default"
```

---

### Task 5: Bidirectional jump, scroll decouple, edit-follow

**Files:**
- Modify: `src/preview.ts` (remove `syncPreviewScroll`; scroll preservation; click-to-jump; `jumpToPreview`; marker; edit-follow)
- Modify: `src/main.ts` (remove scroll-sync listener; wire interactions; jump-to-code tab resolution; Ctrl+J fallback)
- Modify: `src/menu.ts` (add "Jump to Preview" menu item)
- Modify: `src/editor.ts` (add `flashLine`)
- Modify: `src/styles.css` (`.cm-flash-line`, `.typst-jump-marker`)
- Test: `src/__tests__/typst-jump.test.ts` (new), `src/__tests__/editor-flash.test.ts` (new)

**Depends:** Task 2 (jump wrappers + textpos), Task 3 (editor.ts, main.ts, styles.css shared), Task 4 (preview.ts structure: `.typst-doc`, zoom bar, `lastRender`)

**Interfaces:**
- Consumes: `typstJumpFromClick`/`typstJumpFromCursor` and `posToUtf8`/`utf8ToPos` from Task 2; `lastRender`/`.typst-doc`/`.typst-page`/`.typst-zoom` structure from Task 4; `activeTab()`/`switchToTab`/`createTab`/`getText` conventions in `src/main.ts`.
- Produces: `initPreviewInteractions({ onJumpToCode: (t: JumpTarget) => void })` and `jumpToPreview(byte: number): Promise<void>` and `flashPreviewMarker(pageIdx: number, xPt: number, yPt: number, mode: "center" | "nearest")` exported from `preview.ts`; `flashLine(view: EditorView, line: number)` exported from `editor.ts`; `syncPreviewScroll` deleted from `preview.ts`; render pipeline gains an edit-origin flag consumed by `ensureEditVisible`.

- [ ] **Step 1: Write the failing tests**

`src/__tests__/editor-flash.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { flashLine, flashField } from "../editor";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("flashLine", () => {
  it("adds a flash class and removes it after 800ms", () => {
    vi.useFakeTimers();
    const view = new EditorView({ parent: document.body, doc: "a\nb\nc", extensions: [flashField] });
    flashLine(view, 2);
    expect(document.querySelector(".cm-flash-line")).not.toBeNull();
    vi.advanceTimersByTime(900);
    expect(document.querySelector(".cm-flash-line")).toBeNull();
    view.destroy();
  });
});
```

`src/__tests__/typst-jump.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args: unknown) => invokeMock(cmd, args) }));

import { applyTypstResultForTest, initPreviewInteractions, flashPreviewMarker, renderTypstForTest } from "../preview";

const result = {
  pages: ['<svg viewBox="0 0 595 842" width="595pt" height="842pt"></svg>'],
  errors: [],
  gen: 7,
  page_sizes: [{ width: 595, height: 842 }],
};

beforeEach(() => {
  document.body.innerHTML = '<div id="preview"></div>';
  invokeMock.mockReset();
});

describe("click-to-jump math", () => {
  it("converts click fractions into pt coordinates and invokes the command", async () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const svg = document.querySelector("#preview svg") as SVGSVGElement;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 595, height: 842, right: 595, bottom: 842,
    } as DOMRect);
    invokeMock.mockResolvedValueOnce({ file: null, byte: 12 });
    svg.dispatchEvent(new MouseEvent("click", { clientX: 297.5, clientY: 421, bubbles: true }));
    await vi.waitFor(() => expect(onJumpToCode).toHaveBeenCalled());
    expect(invokeMock).toHaveBeenCalledWith("typst_jump_from_click", {
      gen: 7, page: 1, x: 297.5, y: 421,
    });
    expect(onJumpToCode).toHaveBeenCalledWith({ file: null, byte: 12 });
  });

  it("ignores clicks on the zoom bar and error bar", () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const bar = document.createElement("div");
    bar.className = "typst-zoom";
    document.querySelector("#preview")!.appendChild(bar);
    bar.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("no-ops when the jump target is null (whitespace/link)", async () => {
    const onJumpToCode = vi.fn();
    initPreviewInteractions({ onJumpToCode });
    applyTypstResultForTest(result);
    const svg = document.querySelector("#preview svg") as SVGSVGElement;
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 595, height: 842, right: 595, bottom: 842,
    } as DOMRect);
    invokeMock.mockResolvedValueOnce(null);
    svg.dispatchEvent(new MouseEvent("click", { clientX: 10, clientY: 10, bubbles: true }));
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalled());
    expect(onJumpToCode).not.toHaveBeenCalled();
  });
});

describe("scroll decoupling and preservation", () => {
  it("applyTypstResult preserves the pane scroll position", () => {
    const pane = document.querySelector("#preview") as HTMLElement;
    pane.scrollTop = 200;
    applyTypstResultForTest(result);
    expect(pane.scrollTop).toBe(200);
  });
});

describe("jump marker", () => {
  it("places a marker inside the page and removes it after 600ms", () => {
    vi.useFakeTimers();
    const scrollIntoViewSpy = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewSpy;
    applyTypstResultForTest(result);
    const page = document.querySelector(".typst-page") as HTMLElement;
    const svg = page.querySelector("svg") as SVGSVGElement;
    Object.defineProperty(svg, "clientWidth", { value: 595 });
    Object.defineProperty(svg, "clientHeight", { value: 842 });
    flashPreviewMarker(0, 297.5, 421, "center");
    const marker = page.querySelector(".typst-jump-marker") as HTMLElement;
    expect(marker).not.toBeNull();
    expect(marker.style.left).toBe("297.5px");
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "center", inline: "center" });
    vi.advanceTimersByTime(700);
    expect(page.querySelector(".typst-jump-marker")).toBeNull();
    Element.prototype.scrollIntoView = original;
    vi.useRealTimers();
  });
});

describe("edit follow", () => {
  it("queries the cursor position after an edit-origin render but not otherwise", async () => {
    initPreviewInteractions({ onJumpToCode: vi.fn() });
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "compile_typst") return Promise.resolve(result);
      if (cmd === "typst_jump_from_cursor") return Promise.resolve([{ page: 1, x: 10, y: 10 }]);
      return Promise.resolve(null);
    });
    await renderTypstForTest("edit", 42); // edit-origin render with cursor byte 42
    expect(invokeMock).toHaveBeenCalledWith("typst_jump_from_cursor", { gen: 7, byte: 42 });
    invokeMock.mockClear();
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "compile_typst") return Promise.resolve(result);
      return Promise.resolve(null);
    });
    await renderTypstForTest("other", 42);
    expect(invokeMock).not.toHaveBeenCalledWith("typst_jump_from_cursor", expect.anything());
  });
});
```

(Export the `…ForTest` seams from `preview.ts` as thin aliases over the internal functions, `applyTypstResultForTest = applyTypstResult`, and `renderTypstForTest(origin, cursorByte)` calling the typst render path with a mocked `compileTypst` result. If `vitest-mock-extended` is not installed, hand-roll the `vi.hoisted` + `vi.mock` pattern as shown and drop the unused import.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL, `flashLine`, `initPreviewInteractions`, `flashPreviewMarker`, `applyTypstResultForTest`, `renderTypstForTest` not exported; scroll not preserved.

- [ ] **Step 3: Implement**

`src/editor.ts`, add the flash decoration:

```ts
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet } from "@codemirror/view";

const flashEffect = StateEffect.define<{ line: number; on: boolean }>();

export const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(flashEffect)) {
        value = e.value.on
          ? (() => {
              const n = Math.min(Math.max(1, e.value.line), tr.state.doc.lines);
              const line = tr.state.doc.line(n);
              return Decoration.set([Decoration.line({ class: "cm-flash-line" }).range(line.from)]);
            })()
          : Decoration.none;
      }
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Briefly highlight a line (used by render->code jumps). */
export function flashLine(view: EditorView, line: number): void {
  view.dispatch({ effects: flashEffect.of({ line, on: true }) });
  setTimeout(() => view.dispatch({ effects: flashEffect.of({ line, on: false }) }), 800);
}
```

Add `flashField` to `createEditor`'s extension list.

`src/preview.ts`:

1. **Delete** `syncPreviewScroll` (192–201) and its export.
2. In `applyTypstResult`, capture and restore scroll around the `innerHTML` assignment (browsers clamp out-of-range values natively):

```ts
function applyTypstResult(result: TypstResult) {
  const pane = paneEl();
  if (!pane) return;
  if (result.errors.length > 0) {
    /* existing error-bar + last-good-pane handling, unchanged */
    return;
  }
  const scrollTop = pane.scrollTop;
  const scrollLeft = pane.scrollLeft;
  pane.classList.add("typst-preview");
  pane.innerHTML = /* unchanged from Task 4 */;
  lastRender = { gen: result.gen, pageSizes: result.page_sizes };
  ensureZoomBar(pane);
  refreshZoomUI();
  pane.scrollTop = scrollTop;
  pane.scrollLeft = scrollLeft;
}
```

Apply the identical three-line capture/restore around the **markdown** branch's `innerHTML` assignment (wherever `renderPreviewNow` writes markdown HTML into the pane): markdown re-renders are 150 ms-debounced on typing, and without this they reset `#preview` scroll to top, the same annoyance this feature removes for typst.

3. Interactions + jumps:

```ts
import { JumpTarget, PagePoint, typstJumpFromClick, typstJumpFromCursor } from "./fileio";
import { posToUtf8, utf8ToPos } from "./textpos";

let jumpHandler: ((t: JumpTarget) => void) | null = null;

export function initPreviewInteractions(opts: { onJumpToCode: (t: JumpTarget) => void }): void {
  jumpHandler = opts.onJumpToCode;
  const pane = paneEl();
  if (!pane) return;
  pane.addEventListener("click", onPreviewClick);
}

function onPreviewClick(e: MouseEvent): void {
  const pane = paneEl();
  if (!pane || pane.hidden || !lastRender) return;
  const target = e.target as HTMLElement;
  if (target.closest("#preview-error") || target.closest(".typst-zoom")) return;
  const pageEl = target.closest(".typst-page") as HTMLElement | null;
  if (!pageEl) return;
  const pages = Array.from(pane.querySelectorAll<HTMLElement>(".typst-page"));
  const idx = pages.indexOf(pageEl);
  const svg = pageEl.querySelector("svg");
  if (idx < 0 || idx >= lastRender.pageSizes.length || !svg) return;
  const rect = svg.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const size = lastRender.pageSizes[idx];
  const x = ((e.clientX - rect.left) / rect.width) * size.width;
  const y = ((e.clientY - rect.top) / rect.height) * size.height;
  const gen = lastRender.gen;
  typstJumpFromClick(gen, idx + 1, x, y)
    .then((t) => {
      if (t && jumpHandler && lastRender?.gen === gen) jumpHandler(t);
    })
    .catch(() => {});
}

/** Code -> render: scroll the preview to the rendered position of `byte`. */
export async function jumpToPreview(byte: number): Promise<void> {
  const gen = lastRender?.gen;
  if (gen === undefined) return;
  try {
    const pts = await typstJumpFromCursor(gen, byte);
    if (!pts.length || lastRender?.gen !== gen) return;
    flashPreviewMarker(pts[0].page - 1, pts[0].x, pts[0].y, "center");
  } catch {
    /* no-op */
  }
}

/** Place an outline marker at a rendered position; used by both jump directions. */
export function flashPreviewMarker(
  pageIdx: number,
  xPt: number,
  yPt: number,
  mode: "center" | "nearest",
): void {
  const pane = paneEl();
  if (!pane || !lastRender) return;
  const pages = pane.querySelectorAll<HTMLElement>(".typst-page");
  const pageEl = pages[pageIdx];
  const size = lastRender.pageSizes[pageIdx];
  const svg = pageEl?.querySelector("svg") as SVGSVGElement | null;
  if (!pageEl || !size || !svg) return;
  // local (unzoomed) coordinates: ratio against the svg's layout box
  const marker = document.createElement("div");
  marker.className = "typst-jump-marker";
  marker.style.left = `${(xPt / size.width) * svg.clientWidth}px`;
  marker.style.top = `${(yPt / size.height) * svg.clientHeight}px`;
  pageEl.appendChild(marker);
  marker.scrollIntoView({ block: mode, inline: "center" });
  setTimeout(() => marker.remove(), 600);
}

async function ensureEditVisible(byte: number, gen: number): Promise<void> {
  const pane = paneEl();
  if (!pane || pane.hidden) return;
  let pts: PagePoint[];
  try {
    pts = await typstJumpFromCursor(gen, byte);
  } catch {
    return;
  }
  if (!pts.length || lastRender?.gen !== gen) return;
  const p = pts[0];
  const pages = pane.querySelectorAll<HTMLElement>(".typst-page");
  const pageEl = pages[p.page - 1];
  const size = lastRender.pageSizes[p.page - 1];
  const svg = pageEl?.querySelector("svg") as SVGSVGElement | null;
  if (!pageEl || !size || !svg) return;
  const marker = document.createElement("div");
  marker.className = "typst-jump-marker";
  marker.style.left = `${(p.x / size.width) * svg.clientWidth}px`;
  marker.style.top = `${(p.y / size.height) * svg.clientHeight}px`;
  pageEl.appendChild(marker);
  const paneRect = pane.getBoundingClientRect();
  const mRect = marker.getBoundingClientRect();
  const visible = mRect.top >= paneRect.top && mRect.bottom <= paneRect.bottom;
  if (!visible) {
    marker.scrollIntoView({ block: "nearest" });
    setTimeout(() => marker.remove(), 600);
  } else {
    marker.remove();
  }
}
```

4. **Edit-origin threading:** the typst render path gains an origin + cursor byte. `updatePreviewTyp` debounces `(origin: "edit" | "other", cursorByte: number | null)` through to the render function (the existing `debounce` helper forwards the latest arguments, verify; if it swallows args, extend it to forward them). `renderTypstNow` for typst: invoke `compileTypst` as today; on success apply the result; if `origin === "edit" && cursorByte !== null`, call `ensureEditVisible(cursorByte, result.gen)`. The markdown/csv branches ignore the extra arguments. In `src/main.ts`, `onDocChanged` computes `posToUtf8(text, view.state.selection.main.head)` and passes `("edit", byte)`; tab-switch/other triggers pass `("other", null)`.

5. **Test seams** (exported, production behavior unchanged):

```ts
export const applyTypstResultForTest = applyTypstResult;

/** Test seam: runs the real typst render entry point (compile invoke mocked by the test). */
export async function renderTypstForTest(
  origin: "edit" | "other",
  cursorByte: number | null,
): Promise<void> {
  await renderTypstNow({ origin, cursorByte }); // the actual internal entry point, with the test mocking compile_typst
}
```

`src/main.ts`:

- Remove the scroll-sync listener block (~483–489: capture-phase scroll listener on `#editor` calling `syncPreviewScroll(activeScrollDom())`) and the `syncPreviewScroll` import.
- Wire `initPreviewInteractions({ onJumpToCode: jumpToCodeTarget })`.
- Add the jump-to-code target resolution (uses existing tab helpers; `t.file` is a root-relative vpath or `null`):

```ts
import { flashLine } from "./editor";
import { utf8ToPos } from "./textpos";
import { jumpToPreview } from "./preview";
import { JumpTarget } from "./fileio";

function placeCursorAtByte(view: EditorView, byte: number): void {
  const pos = utf8ToPos(getText(view), byte);
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  flashLine(view, view.state.doc.lineAt(pos).number);
  view.focus();
}

function jumpToCodeTarget(t: JumpTarget): void {
  if (t.file === null) {
    placeCursorAtByte(activeTab().view, t.byte);
    return;
  }
  const root = currentTypstProject()?.root; // existing workspace-root helper (main.ts:60-75)
  const open = tabs.tabs.find((tb) => tb.meta.path?.endsWith(t.file!));
  if (open) {
    switchToTab(open.id);
    placeCursorAtByte(open.view, t.byte);
    return;
  }
  if (!root) return; // import outside any resolvable root: silent no-op
  const abs = `${root}/${t.file}`;
  openFileAsTab(abs) // reuse the existing path->tab open flow (startup / sidebar code path)
    .then((view) => view && placeCursorAtByte(view, t.byte))
    .catch(() => {});
}

function jumpToPreviewFromCursor(): void {
  if (document.getElementById("preview")?.hidden) return;
  if (/* current kind !== "typst", the kind applyPreviewMode computes */) return;
  const view = activeTab().view;
  jumpToPreview(posToUtf8(getText(view), view.state.selection.main.head));
}
```

(`openFileAsTab` = whatever function the startup/sidebar flow uses to read a path and create a tab; extract/reuse it. If reading fails, the promise rejects and the catch no-ops.)

- Add a `Ctrl+J` case to the WebView2-swallowed keydown fallback list (~514–536) calling `jumpToPreviewFromCursor()`.

`src/menu.ts`: add a "Jump to Preview" item with accelerator `CmdOrCtrl+J` in the submenu that already holds the zoom/navigation items (~119–121), following the exact `MenuItem` construction + action-callback pattern of its neighbors; the action calls `jumpToPreviewFromCursor` via the same wiring main.ts already uses for menu actions.

`src/styles.css`, append:

```css
.cm-flash-line {
  animation: cm-flash-fade 0.8s ease-out;
}

@keyframes cm-flash-fade {
  from { background: rgba(213, 57, 72, 0.18); }
  to { background: transparent; }
}

.typst-jump-marker {
  position: absolute;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border: 2px solid #d73948;
  border-radius: 3px;
  pointer-events: none;
  animation: typst-marker-fade 0.6s ease-out;
}

@keyframes typst-marker-fade {
  from { opacity: 1; }
  to { opacity: 0; }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all pass, new jump/flash tests green, existing suite green (no test referenced `syncPreviewScroll`; if one did, delete that reference with the function).

- [ ] **Step 5: Commit**

```bash
git add src/preview.ts src/main.ts src/menu.ts src/editor.ts src/styles.css src/__tests__/typst-jump.test.ts src/__tests__/editor-flash.test.ts
git commit -m "feat(typst): bidirectional jump, decoupled scroll and edit-follow"
```

---

### Task 6: Catalog and documentation sweep

**Files:**
- Modify: `README.md` (Typst preview section: zoom, jump, edit-follow; editor: line numbers, highlighting)
- Modify: `CHANGELOG.md` (`[Unreleased]` → `Added` entries)
- Modify: `AGENTS.md` (component table: `src/highlight.ts`, `src/textpos.ts`; update Frontend/Preview rows)

**Depends:** Task 1, Task 2, Task 3, Task 4, Task 5

**Interfaces:**
- Consumes: the shipped behavior of all prior tasks.
- Produces: documentation truth; the catalog gate passes.

- [ ] **Step 1: Update CHANGELOG.md**

```markdown
## [Unreleased]
### Added
- Independent zoom for the Typst preview: Ctrl+wheel over the render plus corner
  controls (−, %, +, Fit); defaults to fit-width and persists.
- Click rendered Typst text to jump to the source line (with a brief flash);
  "Jump to Preview" (Ctrl+J) scrolls the render to the cursor's position.
- The Typst preview keeps its own scroll position across recompiles and no
  longer follows editor scrolling; after edits the edited location is brought
  into view. Markdown preview no longer follows editor scrolling either.
- Line numbers in the editor for all file types.
- Syntax highlighting for Typst (typst.app palette) and Markdown source,
  in light and dark themes.
```

- [ ] **Step 2: Update README.md**

In the Typst/preview section, document: preview zoom (wheel + corner controls, fit-width default, persisted), click-to-jump and `Ctrl+J` jump-to-preview (including jumps into imported files opening that file), scroll independence + edit-follow, line numbers, and typst/markdown highlighting with the typst.app-derived palette (dark derived).

- [ ] **Step 3: Update AGENTS.md component table**

Add rows for `src/highlight.ts` (syntax highlight palette/styles) and `src/textpos.ts` (UTF-16↔UTF-8 offset conversion); update the Frontend/Preview row wording if it enumerates editor features.

- [ ] **Step 4: Catalog gate check**

Verify against the AGENTS.md "Adding features" list, no entry is missing or disagrees:
- `src-tauri/src/main.rs`: both new commands registered, cache managed. ✓ (Task 1)
- `src/fileio.ts`: wrappers + types. ✓ (Task 2)
- `src-tauri/tauri.conf.json`: file associations unchanged, no change needed. ✓
- `src-tauri/capabilities/default.json`: no change (custom-command precedent). ✓
- `package.json` / `src-tauri/Cargo.toml`: dependency catalogs updated. ✓ (Tasks 1, 3)
- `index.html`: intentionally unchanged (zoom bar and markers are TS-built, error-bar precedent). ✓
- `README.md`, `CHANGELOG.md`, component table. ✓ (this task)

- [ ] **Step 5: Run the full verification suite**

Run: `npm test` and `cd src-tauri && cargo test`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add README.md CHANGELOG.md AGENTS.md
git commit -m "docs: typst preview interaction and editor highlighting"
```

---

## Final manual smoke checklist (dev machine, `npm run tauri dev`)

1. Open a `.typ` file with multi-page content: pages render stacked, centered, with subtle shadow; line numbers visible.
2. Ctrl+wheel over the preview zooms; corner −/+/Fit work; label shows `Fit` then percents; zoom survives app restart; resizing the pane re-fits in Fit mode.
3. Scroll the editor: preview does not move. Scroll the preview: editor does not move. Type: preview re-renders in place, scroll kept, and scrolls minimally if the edit is off-screen.
4. Click rendered text: cursor lands on the corresponding source line, editor scrolls there, line flashes. Clicking a rendered word defined in an imported file opens/switches to that tab.
5. `Ctrl+J` (and the menu item): preview scrolls to the cursor's rendered location with a marker flash.
6. Dark theme: tokens, gutters, pages, zoom bar all legible.
7. Markdown tab: line numbers + highlighting; preview behaves as before except it no longer follows editor scrolling.
