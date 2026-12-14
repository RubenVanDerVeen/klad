# Preview zoom top bar: implementation plan

- Spec: `docs/artifacts/features/preview-zoom-bar/2026-12-14-preview-zoom-bar-design.md`
- Branch: `feat/preview-zoom-bar` (cut from `main`)
- Repo: `/home/ruben/projects/Tools/klad` (Tauri 2, vanilla TS frontend, Vitest)
- Line numbers below come from v0.10.1 recon plus the lean-plan review; verify
  against the current file before editing, the shapes are stable.
- Versioning (AGENTS.md): canonical source `src-tauri/tauri.conf.json` ->
  `version`; expected bump **patch, 0.10.1 -> 0.10.2** at release cut,
  syncing `package.json` and `src-tauri/Cargo.toml`, moving `[Unreleased]` to
  `[0.10.2] 2026-12-14`. The bump happens at release cut (documenter/shipper
  tail), not in the implementation tasks.
- One implementation commit for Tasks 1+2 (spec: "Implementation lands as a
  single Conventional Commit bundling the bar and the wheel guard; one
  logical change"), then a docs commit, then the release commit at cut.

## Global verification commands (AGENTS.md)

- `npm test` (Vitest, all frontend tests)
- `npx tsc --noEmit` (type check)
- `cd src-tauri && cargo test` (Rust; this plan touches no Rust, must stay
  green and unchanged)

No em-dashes in any staged markdown (repo pre-commit rule). Commit messages
follow Conventional Commits 1.0.0 (`.githooks/commit-msg` enforces).

## Key code facts (verified by the lean-plan review)

- `pane()` in `src/preview.ts:28-30` returns `document.getElementById("preview")!`.
  `#preview` is itself the scroll container (`src/styles.css:79-86`,
  `overflow: auto; padding: 0 16px`).
- `buildZoomBar()` (`src/preview.ts:316-338`) creates `div.typst-zoom` with
  buttons `-`, `span.typst-zoom-label`, `+`, `Fit`; each button click calls
  `ev.stopPropagation()` then `nudgePreviewZoom(±10)` / `setPreviewZoom(0)`.
- `ensureZoomBar(pane)` (`src/preview.ts:340-346`) rebuilds the bar when
  `!zoomBarEl?.isConnected` and appends it as the LAST child; called from
  `applyTypstResult` after `p.innerHTML = ...` wipes the pane (line 180).
- Label updates are DONE: `refreshZoomUI()` exists (`src/preview.ts:348-353`)
  and is called by `setPreviewZoom` (`:227-232`), the render path (`:185`),
  the bar rebuild (`:344`), and the ResizeObserver refit (`:363`); the
  existing wheel test (`src/__tests__/preview-zoom.test.ts:110-118`) already
  asserts `Fit` -> `110%` -> `120%` without a re-render. Do not add any label
  mechanism.
- `zoomLabel()` (`src/preview.ts:312-314`) renders `Fit` or `NNN%`; zoom state
  is module-level `previewZoom` (0 = fit-width, else 10..500), applied via
  CSS `zoom` on `.typst-doc`, persisted through the settings path.
- `onPreviewWheel` (`src/preview.ts:238-242`): `if (!e.ctrlKey) return;
  e.preventDefault(); nudgePreviewZoom(e.deltaY < 0 ? 10 : -10);` registered
  capture + non-passive on `#preview` in `initPreviewZoom` (`:358`). The
  preview-kind module state written by `setPreviewKind` is readable around
  `:35`.
- Guards that keep working unchanged: `target?.closest(".typst-zoom")` in
  pointerdown (`:267`) and in the click handler (`:449`).
- `#preview-error` is prepended to the pane, `position: sticky; top: 0`,
  `z-index: 5`, full-bleed via `margin: 0 -16px` (`src/styles.css:231-248`).
- Existing zoom CSS: `src/styles.css:442-480` (floating box style).
- Test pattern: `src/__tests__/preview-zoom.test.ts` uses the
  `// @vitest-environment jsdom` pragma, mocks `@tauri-apps/api/core`
  (`invoke`), builds `<div id="preview"></div>` in `beforeEach`, calls
  `setPreviewKind("typ")` + `setPreviewVisible(true)`, renders via
  `renderPreviewNow(...)` + `vi.waitFor`, and dispatches real `WheelEvent`s.
  jsdom has no `PointerEvent` and no `ResizeObserver`; test structure and
  state only.

---

### Task 1: Zoom bar becomes a pinned top strip

**Files:**
- Modify: `src/preview.ts` (`ensureZoomBar`, one line)
- Modify: `src/styles.css` (`.typst-zoom` rules, light + dark)
- Test: `src/__tests__/preview-zoom.test.ts` (one assertion swap)

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `.typst-zoom` as a prepended, sticky, full-bleed top strip. No
  new exports, no new functions; later tasks consume only the existing module
  surface.

- [ ] **Step 1: Swap the child-order assertion**

In `src/__tests__/preview-zoom.test.ts`, find the existing assertion that the
zoom bar is the pane's LAST child (recon:
`expect(preview.lastElementChild?.classList.contains("typst-zoom")).toBe(true)`,
around line 69). Replace it with:

```ts
expect(preview.firstElementChild?.classList.contains("typst-zoom")).toBe(true);
expect(preview.lastElementChild?.classList.contains("typst-zoom")).toBe(false);
```

Do not add other tests: the existing wheel/label tests cover zoom behavior,
and jsdom cannot compute sticky layout, so child order is the whole
structural contract.

- [ ] **Step 2: Run the tests, verify the swap fails**

Run: `npx vitest run src/__tests__/preview-zoom.test.ts`
Expected: FAIL on the swapped child-order assertions only (the bar is
currently the last child); all other tests in the file pass.

- [ ] **Step 3: Implement**

a) `src/preview.ts`, in `ensureZoomBar()`: replace `pane.appendChild(zoomBarEl)`
   with `pane.prepend(zoomBarEl)` so the bar's natural flow position is the
   top of the pane. The error bar, also prepended, still lands ahead of it.

b) `src/styles.css`: replace the floating-box `.typst-zoom` rules
   (`:442-480`) with a full-bleed top strip, keeping the class name, the
   button rules, and the label rule:

```css
/* Typst zoom bar: sticky full-bleed strip atop the preview pane */
.typst-zoom {
  position: sticky;
  top: 0;
  left: 0;
  z-index: 4;
  margin: 0 -16px;
  display: flex;
  gap: 2px;
  padding: 4px 8px 4px 16px;
  background: #ffffff;
  border-bottom: 1px solid #d9d9de;
  user-select: none;
}
[data-theme="dark"] .typst-zoom { background: #232327; border-color: #33333a; }
.typst-zoom button { border: none; background: transparent; border-radius: 4px; padding: 2px 8px; cursor: pointer; font: inherit; }
.typst-zoom button:hover { background: #efeff2; }
[data-theme="dark"] .typst-zoom button:hover { background: #33333a; }
.typst-zoom-label { min-width: 3.5em; text-align: center; align-self: center; font-size: 0.85em; opacity: 0.8; }
```

Notes: `top: 0` pins vertically; `left: 0` pins horizontally when the zoomed
`.typst-doc` overflows (the reported bug); `margin: 0 -16px` cancels the
pane's `0 16px` padding (error-bar precedent); `z-index: 4` stays below the
error bar's `5` so a shown error banner wins the sticky overlap; the
`padding-left: 16px` re-aligns the first button with page content. Remove the
old `bottom`, `margin-left: auto`, `margin-top: auto`, `width: max-content`,
`border-radius`, and `box-shadow` declarations.

- [ ] **Step 4: Run the tests, verify they pass**

Run: `npx vitest run src/__tests__/preview-zoom.test.ts`
Expected: PASS. Then `npm test` and `npx tsc --noEmit`.
Expected: full suite green, no type errors.

- [ ] **Step 5: No commit yet**

Per the spec, Tasks 1 and 2 land as ONE commit at the end of Task 2. Leave
the working tree dirty and dispatch Task 2.

---

### Task 2: Guard ctrl+wheel zoom to the typst preview kind

**Files:**
- Modify: `src/preview.ts` (`onPreviewWheel`, one guard)
- Test: `src/__tests__/preview-zoom.test.ts`

**Depends:** Task 1

**Interfaces:**
- Consumes: Task 1's prepended bar (the test observes state through the
  label, which must still exist in the pane).
- Produces: `onPreviewWheel` ignores non-`typ` preview kinds. No new exports
  (do not add a `previewZoomForTest` seam; observe state via the label).

- [ ] **Step 1: Write the failing test**

In `src/__tests__/preview-zoom.test.ts`, add inside the existing `describe`
(reuse the file's render setup exactly; render one successful Typst result
first as the other tests do, so the bar and label exist, then call
`initPreviewZoom()` as the existing wheel test does around line 103: it
registers the wheel listener, which `beforeEach` does NOT):

```ts
it("ctrl+wheel over a markdown preview does not mutate the typst zoom", async () => {
  // render a successful typst result as the other tests do, then:
  initPreviewZoom();
  setPreviewKind("md");
  const preview = document.getElementById("preview")!;
  const label = preview.querySelector(".typst-zoom-label")!;
  expect(label.textContent).toBe("Fit");
  const ev = new WheelEvent("wheel", {
    ctrlKey: true,
    deltaY: -100,
    bubbles: true,
    cancelable: true,
  });
  preview.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(false);
  expect(label.textContent).toBe("Fit");
});
```

No re-render happens after `setPreviewKind("md")`, so the rendered Typst
content and the bar stay in the pane; only the kind state flips.

- [ ] **Step 2: Run the test, verify it fails**

Run: `npx vitest run src/__tests__/preview-zoom.test.ts`
Expected: the new test FAILS (today the handler nudges regardless of kind:
the label becomes `110%` and `defaultPrevented` is true).

- [ ] **Step 3: Implement**

`src/preview.ts`, guard the kind in `onPreviewWheel` (readable module state
written by `setPreviewKind`, around `:35`; check its actual name):

```ts
function onPreviewWheel(e: WheelEvent): void {
  if (!e.ctrlKey || previewKind !== "typ") return;
  e.preventDefault();
  nudgePreviewZoom(e.deltaY < 0 ? 10 : -10);
}
```

- [ ] **Step 4: Run the tests, verify they pass**

Run: `npx vitest run src/__tests__/preview-zoom.test.ts`
Expected: PASS, including the existing typ-kind wheel test (still nudges and
still preventDefaults). Then `npm test`, `npx tsc --noEmit`, and
`cd src-tauri && cargo test` (Rust unchanged, green).

- [ ] **Step 5: Commit Tasks 1+2 as one commit**

```bash
git add src/preview.ts src/styles.css src/__tests__/preview-zoom.test.ts
git commit -m "feat(preview): pin zoom controls as a top bar in the typst preview" -m "The zoom bar moves from a floating corner box that scrolled away with the
paper to a sticky full-bleed strip at the top of the preview pane, and
ctrl+wheel zoom is ignored outside the typst preview so it can no longer
mutate the persisted zoom while a markdown or csv preview is shown."
```

---

### Task 3: Docs, catalogs, and the choices supersession note

**Files:**
- Modify: `README.md` (preview zoom description, Linux pinch note)
- Modify: `CHANGELOG.md` (new `[Unreleased]` entries)
- Modify: `AGENTS.md` (Preview bullet in Key Facts, only if it names the zoom UI)
- Modify: `docs/artifacts/choices/2026-12-12-typst-preview-pane-dom-decision.md` (partial supersession note)

**Depends:** Task 1, Task 2

**Interfaces:**
- Consumes: shipped behavior from Tasks 1 and 2 (bar position, wheel guard).
- Produces: documentation only; no code.

- [ ] **Step 1: Grep and update the docs**

- `grep -n "zoom" README.md` and update the Typst preview zoom description:
  controls now live in a slim bar pinned to the top of the preview pane that
  never scrolls with the document (buttons `-` / `Fit` or `NNN%` / `+` /
  `Fit`, ctrl+wheel everywhere). Add one sentence: on Linux, WebKitGTK does
  not forward trackpad pinch to the page, so pinch is not available; use the
  bar or ctrl+wheel.
- `CHANGELOG.md`: under a new `## [Unreleased]` heading:

```markdown
## [Unreleased]

### Added

- Typst preview zoom controls as a slim bar pinned to the top of the preview
  pane (typst.app style), no longer scrolling away with the document.

### Fixed

- The preview zoom bar used to move with the paper when panning a zoomed
  document horizontally.
- Ctrl+wheel over a Markdown or CSV preview silently changed the persisted
  Typst zoom; it is now ignored outside the Typst preview.
```

- `AGENTS.md` Key Facts, Preview bullet: if it describes the zoom UI, mention
  the pinned top bar; otherwise leave it alone. Do not touch the component
  table (no component boundaries changed).
- `docs/artifacts/choices/2026-12-12-typst-preview-pane-dom-decision.md`:
  append this line at the end of the file (records the partial supersession
  required by the spec; the close-out documenter adds the new decision entry
  and index row):

```markdown
Superseded in part 2026-12-14: the zoom bar is now the first content child of
`#preview` (after the error bar), prepended so a sticky top strip can pin;
every other clause (TS-built, `isConnected` invalidated, lazily recreated, no
`index.html` change) is unchanged. Source:
docs/artifacts/features/preview-zoom-bar/2026-12-14-preview-zoom-bar-design.md.
```

No em-dashes in any of these files' new text.

- [ ] **Step 2: Verify**

Run: `npm test` (unchanged, green) and skim for stale zoom descriptions
(`grep -ni "zoom" README.md AGENTS.md CHANGELOG.md`).

- [ ] **Step 3: Commit**

```bash
git add README.md CHANGELOG.md AGENTS.md docs/artifacts/choices/2026-12-12-typst-preview-pane-dom-decision.md
git commit -m "docs: update changelog and readme for the preview zoom bar"
```

---

## Manual smoke checklist (for the user, after merge)

Run `npm run tauri dev` with a multi-page `.typ` document:

1. Zoom in (bar `+` or ctrl+wheel) until pages overflow horizontally; pan
   left/right: the top bar stays pinned to the pane's top-left, never moves
   with the paper.
2. Scroll down: the bar stays at the top; first button stays aligned with
   page content.
3. Break the document (syntax error): the error banner stacks above the zoom
   bar, no overlap while unscrolled.
4. `+`, `-`, `Fit`, ctrl+wheel: the label updates immediately.
5. Dark theme: strip background/border contrast is right; button hover works.
6. Open a Markdown preview: ctrl+wheel over it does nothing (check settings:
   `previewZoom` unchanged).
7. Linux trackpad pinch: still inert (expected; documented in README).
