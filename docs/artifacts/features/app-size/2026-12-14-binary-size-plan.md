# Plan: Klad binary size - slimming + klad-lite flavor

- **Spec:** `docs/artifacts/features/app-size/2026-12-14-binary-size-design.md`
- **Branch:** `feat/app-size` (cut from the default branch)
- **Expected version bump at release:** minor (`0.10.2` → `0.11.0`); canonical source `src-tauri/tauri.conf.json`, sync targets `package.json` and `src-tauri/Cargo.toml`. Bump is deliberate at release time, not part of these tasks.
- **Baseline (to re-measure in Task 1):** `src-tauri/target/release/klad` = 55,304,632 bytes.

## File structure

| File | Change | Responsibility |
|---|---|---|
| `src-tauri/Cargo.toml` | Modify | Release profile knobs (Task 1); `[features]` + optional typst deps (Task 2) |
| `src-tauri/src/typst_compile.rs` | Modify | cfg-gate typst implementation; stub commands + marker in lite (Task 2) |
| `src-tauri/src/main.rs` | Verify only | Must compile unchanged in both flavors |
| `src/preview.ts` | Modify | Catch the marker rejection in `renderTypstNow`, show notice (Task 3) |
| `src/__tests__/typst-unavailable.test.ts` | Create | Test for the lite notice (Task 3) |
| `README.md`, `CHANGELOG.md` | Modify | Document lite flavor + measured sizes (Task 4) |

No new files elsewhere; no CI changes (spec non-goal).

---

### Task 1: Release profile slimming with before/after measurement

**Files:**
- Modify: `src-tauri/Cargo.toml:24-26` (the `[profile.release]` section only)

**Depends:** none

**Interfaces:**
- Consumes: none.
- Produces: measured full-build release binary size and `compiles_trivial_doc` test timing, before and after the profile change (Task 4's CHANGELOG entry cites these numbers).

- [ ] **Step 1: Record the baseline binary size**

```bash
cd src-tauri && cargo build --release && ls -l target/release/klad
```

Expected: a fresh build; size ≈ 55,304,632 bytes (± small delta if HEAD moved since the Sep 5 build). Record the exact byte count.

- [ ] **Step 2: Record the baseline compile timing**

```bash
cd src-tauri && time cargo test --release compiles_trivial_doc
cd src-tauri && time cargo test --release compiles_trivial_doc
```

Expected: `test result: ok. 1 passed` (15 typst tests exist; the filter runs one). Run it **twice** and record the second run's time: the first may (re)build the test-profile artifacts, the second is fully cached and isolates test execution - the proxy for preview compile latency. Step 4 uses the same two-run method so the numbers are comparable.

- [ ] **Step 3: Apply the profile**

Replace the `[profile.release]` section (currently `strip = true` / `lto = "thin"`) with:

```toml
[profile.release]
strip = true
lto = true
codegen-units = 1
opt-level = "s"
panic = "abort"
```

Notes for the skeptical reviewer: `panic = "abort"` is the Tauri-recommended size setting; cargo ignores `panic` for test profiles, so `cargo test` and `cargo test --release` still link unwinding (a benign `warning: `panic` setting is ignored for `test` profile` may appear - leave it). Fat LTO + 1 codegen unit slow release builds; accepted per spec.

- [ ] **Step 4: Re-measure size and timing**

```bash
cd src-tauri && cargo build --release && ls -l target/release/klad
cd src-tauri && time cargo test --release compiles_trivial_doc
cd src-tauri && time cargo test --release compiles_trivial_doc
```

Expected: full rebuild (the profile change invalidates the cache - that build is slow, which is expected and is NOT the latency signal); binary smaller than the Step 1 baseline (expect roughly 10–25% off, i.e. ~42–50MB). Record the size, and the **second** timing run's time (fully cached, test execution only) - comparable to Step 2's second run.

- [ ] **Step 5: Compile-speed regression check**

If the Step 4 **second-run** timing is more than **1.5×** the Step 2 **second-run** baseline, add per-package overrides at the end of `Cargo.toml` and re-run Step 4:

```toml
[profile.release.package.typst-layout]
opt-level = 3

[profile.release.package.typst-eval]
opt-level = 3
```

If within 1.5×, do not add them (spec: defer unless visibly slower). Either way, note the timing delta in the task report - the user does the final Windows preview-latency smoke test.

- [ ] **Step 6: Full test suite + clean warnings**

```bash
cd src-tauri && cargo test && cargo check 2>&1 | tee /tmp/opencode/check.log
```

Expected: all tests pass (same set as before the change); no warnings in the check output.

- [ ] **Step 7: Commit**

```bash
git add src-tauri/Cargo.toml
git commit -m "perf: slim the release profile (fat LTO, single codegen unit, opt-level s, panic abort)"
```

---

### Task 2: Typst cargo feature gate (klad-lite builds)

**Files:**
- Modify: `src-tauri/Cargo.toml` (the `[dependencies]` typst entries, lines 17–22, plus a new `[features]` table)
- Modify: `src-tauri/src/typst_compile.rs` (cfg-gating; no logic changes to the full-build path)
- Verify only: `src-tauri/src/main.rs` (must compile unchanged in both flavors)

**Depends:** Task 1

**Interfaces:**
- Consumes: Task 1's `[profile.release]` (same file, serialized after it).
- Produces: the cross-boundary error marker - lite stubs return `Err` with the exact string `"typst-preview-unavailable: Typst preview is not available in this build"`; the constant `TYPST_UNAVAILABLE = "typst-preview-unavailable"` in `typst_compile.rs`. Task 3's frontend matches `String(err).includes("typst-preview-unavailable")`. Also produces: the lite binary size for Task 4's CHANGELOG.

- [ ] **Step 1: Feature declarations in `Cargo.toml`**

Add a `[features]` table and make the six typst deps optional. The `[dependencies]` section ends up as:

```toml
[features]
default = ["typst"]
typst = ["dep:typst", "dep:typst-assets", "dep:typst-svg", "dep:typst-layout", "dep:typst-kit", "dep:typst-ide"]

[dependencies]
tauri = { version = "2", features = ["protocol-asset"] }
tauri-plugin-dialog = "2"
tauri-plugin-single-instance = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
encoding_rs = "0.8"
chardetng = "0.1"
typst = { version = "0.15.1", optional = true }
typst-assets = { version = "0.15.1", features = ["fonts"], optional = true }
typst-svg = { version = "0.15.1", optional = true }
typst-layout = { version = "0.15.1", optional = true }
typst-kit = { version = "0.15.1", features = ["system-packages", "universe-packages", "system-downloader"], optional = true }
typst-ide = { version = "0.15.1", optional = true }
```

(`[package]`, `[build-dependencies]`, `[profile.release]` and any Task 1 additions stay untouched.)

- [ ] **Step 2: Add the marker constant in `typst_compile.rs`**

Unconditional, near the top (after the imports):

```rust
/// Cross-boundary contract: lite builds (feature "typst" disabled) return
/// this marker from every typst command; `src/preview.ts` matches the
/// `typst-preview-unavailable` prefix to show its unavailable notice.
/// Change both sides together.
#[cfg(not(feature = "typst"))]
pub(crate) const TYPST_UNAVAILABLE: &str = "typst-preview-unavailable";

#[cfg(not(feature = "typst"))]
fn unavailable() -> String {
    format!("{TYPST_UNAVAILABLE}: Typst preview is not available in this build")
}
```

(Both are lite-only: in full builds they would be dead code, and in lite builds they are used by the stubs. The frontend keeps its own copy of the marker string - the contract is documented on both sides.)

- [ ] **Step 3: Make `PreviewCache` compile in both flavors**

The struct stays unconditional with a cfg'd field; the cache internals stay gated:

```rust
/// The last successful compile, kept for jump queries.
#[derive(Default)]
pub struct PreviewCache {
    #[cfg(feature = "typst")]
    inner: Mutex<Option<CachedCompile>>,
}
```

Gate with `#[cfg(feature = "typst")]`: the `CachedCompile` struct and the whole `impl PreviewCache { ... }` block (store + test-only `peek_for_test`). The Send/Sync assertion references `PreviewCache` (not `SingleFileWorld`) and compiles in both flavors - gating it is optional. The `std::sync` import is typst-only (in lite builds neither `Mutex` nor `OnceLock` is referenced once the field and impl are gated):

```rust
#[cfg(feature = "typst")]
use std::sync::{Mutex, OnceLock};
```

- [ ] **Step 4: Duplicate the three commands as cfg pairs**

Keep the real commands exactly as they are, adding one attribute line above each (`#[cfg(feature = "typst")]` goes above the existing `#[tauri::command(async)]`), and add a stub twin for each under `#[cfg(not(feature = "typst"))]`. Pattern for `compile_typst` (apply the same pattern to `typst_jump_from_click` and `typst_jump_from_cursor`, with their real signatures - params and return types copied verbatim from the real command):

```rust
#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
pub fn compile_typst(
    state: tauri::State<'_, PreviewCache>,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    compile_impl(&state, text, path, root, overrides)
}

/// Lite-build stub: the preview frontend matches `TYPST_UNAVAILABLE`.
#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)]
#[allow(unused_variables)]
pub fn compile_typst(
    state: tauri::State<'_, PreviewCache>,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    Err(unavailable())
}
```

Stub bodies for the two jump commands: `Err(unavailable())` (same `#[allow(unused_variables)]`, signatures copied verbatim: `typst_jump_from_click(state, gen: u64, page: usize, x: f64, y: f64) -> Result<Option<JumpTarget>, String>`, `typst_jump_from_cursor(state, gen: u64, byte: usize) -> Result<Vec<PagePoint>, String>`). Keep the param names - Tauri matches IPC args by name; do not underscore-prefix them.

- [ ] **Step 5: Gate everything else that references a typst symbol**

Rule: anything importing or referencing `typst`, `typst_assets`, `typst_kit`, `typst_layout`, `LazyHash`, `OnceLock`, `SystemTime`, `UNIX_EPOCH`, or `PathBuf` gets `#[cfg(feature = "typst")]` (each `use` line gets its own cfg attribute). Known inventory from the current file: the typst `use` block (lines 29–43), `SingleFileWorld` and the vpath-resolution helpers it uses, `system_packages()` (lines 174–185), `fonts()` (lines 187–206), `compile_with_packages` (its `#[cfg(test)]` becomes `#[cfg(all(test, feature = "typst"))]`), `compile_impl`, `jump_from_click_impl`, `jump_from_cursor_impl`, `compile_with_world`, and `mod tests` (its `#[cfg(test)]` becomes `#[cfg(all(test, feature = "typst"))]`).

Stays unconditional: `use serde::Serialize;`, `use std::collections::HashMap;`, the DTO structs (`TypstError`, `TypstResult`, `PageSize`, `JumpTarget`, `PagePoint` - they reference no typst symbols), `PreviewCache`, the marker constant, `unavailable()`, and the three command pairs.

- [ ] **Step 6: Both flavors compile warning-free**

```bash
cd src-tauri && cargo check 2>&1 | tee /tmp/opencode/check-full.log
cd src-tauri && cargo check --no-default-features 2>&1 | tee /tmp/opencode/check-lite.log
```

Expected: no errors and no warnings in either log. Fix any residual unused-import/unused-symbol warnings by moving the offending item under the right cfg. Also confirm `src-tauri/src/main.rs` was NOT modified (`git diff --stat src-tauri/src/main.rs` → empty) - the module decl, `.manage(typst_compile::PreviewCache::default())`, and all three `generate_handler!` entries must compile unchanged in both flavors.

- [ ] **Step 7: Both flavors pass tests; record sizes**

```bash
cd src-tauri && cargo test
cd src-tauri && cargo test --no-default-features
cd src-tauri && cargo build --release && ls -l target/release/klad
cd src-tauri && cargo build --release --no-default-features && ls -l target/release/klad
```

Expected: default test run = same 15 typst tests + fs tests pass; lite run = fs tests pass with the typst `mod tests` compiled out; full release binary ≈ Task 1's result (the gate adds ~nothing); lite release binary much smaller - expect roughly 8–15MB. Record both sizes.

- [ ] **Step 8: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/typst_compile.rs
git commit -m "feat(typst): gate the typst stack behind a default-on cargo feature for klad-lite builds"
```

---

### Task 3: Frontend unavailable notice for lite builds

**Files:**
- Modify: `src/preview.ts` (`renderTypstNow`, around lines 369–384)
- Create: `src/__tests__/typst-unavailable.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: the marker contract from the spec (implemented by Task 2's Rust stubs): a rejected `compileTypst` promise whose message contains the exact substring `typst-preview-unavailable`.
- Produces: none (leaf task).

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/typst-unavailable.test.ts`, mirroring the harness of `src/__tests__/typst-error-bar.test.ts` (same imports, same `beforeEach` body). If `renderPreviewNow`'s call signature differs from the sketch below, copy the exact render-trigger call from `typst-error-bar.test.ts` - the `vi.waitFor` + assertions stay identical.

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { renderPreviewNow, setPreviewKind, setPreviewVisible } from "../preview";

const invokeMock = vi.mocked(invoke);

describe("typst unavailable notice (lite builds)", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="content"><div id="preview"></div></div>';
    invokeMock.mockReset();
    setPreviewKind("typ");
    setPreviewVisible(true);
  });

  it("shows the unavailable notice when compile_typst rejects with the marker", async () => {
    invokeMock.mockRejectedValueOnce(
      "typst-preview-unavailable: Typst preview is not available in this build",
    );
    renderPreviewNow("= Hello");
    await vi.waitFor(() => {
      expect(document.getElementById("preview-error")).not.toBeNull();
    });
    const bar = document.getElementById("preview-error");
    expect(bar?.textContent).toContain("Typst preview is not available in this build");
  });
});
```

(`renderPreviewNow` returns `void` - it fire-and-forgets the render, hence the `vi.waitFor`; this mirrors `typst-error-bar.test.ts`.)

- [ ] **Step 2: Run it and verify it fails**

```bash
npm test -- src/__tests__/typst-unavailable.test.ts
```

Expected: FAIL - `renderTypstNow` does not catch the rejection, so no error bar appears (and possibly an unhandled rejection is reported).

- [ ] **Step 3: Implement the catch in `renderTypstNow`**

In `src/preview.ts`, add a module-level constant near the other preview constants:

```ts
/** Cross-boundary contract with the Rust stubs: see `TYPST_UNAVAILABLE` in
 *  `src-tauri/src/typst_compile.rs` (lite builds only). Change both together. */
const TYPST_UNAVAILABLE_MARKER = "typst-preview-unavailable";
```

and change the top of `renderTypstNow` so the compile call is guarded (everything after the try/catch stays exactly as it is):

```ts
async function renderTypstNow(
  text: string,
  origin: "edit" | "other" = "other",
  cursorByte: number | null = null,
): Promise<void> {
  const token = ++renderToken;
  const proj = typstProjectProvider?.() ?? null;
  lastCompileRoot = proj?.root ?? null;
  let result: TypstResult;
  try {
    result = await compileTypst(...typstCompileArgs(text, proj));
  } catch (err) {
    if (String(err).includes(TYPST_UNAVAILABLE_MARKER)) {
      showErrorBar([
        { message: "Typst preview is not available in this build.", line: null, file: null },
      ]);
      return;
    }
    throw err;
  }
  if (!pickRender(token, renderToken)) return; // stale; a newer render is in flight
  applyTypstResult(result);
  // edit-follow: only after a clean render (an error keeps the last-good pane)
  if (origin === "edit" && cursorByte !== null && result.errors.length === 0) {
    await ensureEditVisible(cursorByte, result.gen);
  }
}
```

(`showErrorBar` and the `TypstError` shape `{ message, line, file }` already exist in `preview.ts` / `fileio.ts` - no new DOM code; the notice reuses the error bar, is closeable, and is cleared by the existing `hideErrorBar()` calls on md/csv renders.)

- [ ] **Step 4: Run the new test, then the full suite and build**

```bash
npm test
npm run build
```

Expected: all 26 test files pass, including the new one; `tsc && vite build` succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/preview.ts src/__tests__/typst-unavailable.test.ts
git commit -m "feat(preview): show an unavailable notice for the typst preview in lite builds"
```

---

### Task 4: Document the lite flavor and the measured sizes

**Files:**
- Modify: `CHANGELOG.md` (the `[Unreleased]` section, after line 9)
- Modify: `README.md` (the `## Development` code block, around lines 120–130, and `## Typst preview`, around line 43)

**Depends:** Task 1, Task 2

**Interfaces:**
- Consumes: Task 1's measured full-build size before/after; Task 2's measured lite binary size.
- Produces: none (leaf task).

- [ ] **Step 1: CHANGELOG `[Unreleased]` entry**

Insert after `## [Unreleased]` (numbers: use the actual byte/MB values from the Task 1 and Task 2 reports; if unavailable, `ls -l src-tauri/target/release/klad` both flavors and convert):

```markdown
## [Unreleased]

### Added

- Klad-lite build flavor: `npm run tauri build -- --no-default-features`
  produces a much smaller binary without the Typst preview (about X MB
  instead of Y MB). Editing and syntax highlighting of `.typ` files still
  work; the preview pane shows an "not available in this build" notice.

### Changed

- Smaller release binary: the release profile now uses fat LTO, a single
  codegen unit, `opt-level = "s"`, and `panic = "abort"` (about Y MB →
  Z MB for the full build).
```

- [ ] **Step 2: README additions**

In `## Development`, add one line to the existing shell block after `npm run tauri build  # local installer`:

```sh
npm run tauri build -- --no-default-features  # klad-lite: no Typst preview, much smaller
```

In `## Typst preview`, add at the end of the section's first paragraph (before the `### Zoom` heading):

```markdown
Not available in klad-lite builds (`--no-default-features`): the preview
pane then shows a notice instead. Editing, saving, and syntax highlighting
of `.typ` files keep working.
```

- [ ] **Step 3: Verify numbers and catalog cross-check**

```bash
grep -n "Unreleased" -A 16 CHANGELOG.md
grep -n "no-default-features" README.md
```

Expected: numbers in the changelog match the recorded measurements; README mentions the lite command. Catalog check per AGENTS.md: no other catalogs need entries (spec section 4 - `main.rs`, `fileio.ts`, `tauri.conf.json`, `capabilities/default.json`, `package.json` intentionally unchanged).

- [ ] **Step 4: Commit**

```bash
git add CHANGELOG.md README.md
git commit -m "docs: document the klad-lite flavor and the slimmer release binary"
```

---

## Final verification (after all tasks)

```bash
cd src-tauri && cargo test && cargo test --no-default-features
cd src-tauri && cargo build --release && ls -l target/release/klad
cd src-tauri && cargo build --release --no-default-features && ls -l target/release/klad
npm test && npm run build
```

All green; both release binaries recorded. User-facing smoke test on Windows before the next release: live-preview latency feels unchanged on the full build; the lite build opens/edits/saves `.typ` files with highlighting and shows the unavailable notice when the preview is toggled.

## Out of scope (recorded, not planned)

- Wiring the lite flavor into `.github/workflows/release.yml` (separate decision).
- Per-crate `opt-level = 3` overrides (added in Task 1 only if the timing regresses past 1.5×).
- Annotating the superseded size estimate in `docs/artifacts/features/typst/2026-08-10-typst-single-file-preview-design.md:235` - documenter handles at close-out per spec.
