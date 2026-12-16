# App styling rework  -  implementation plan

Date: 2026-12-16
Spec: `docs/artifacts/features/styling-rework/2026-12-16-styling-rework-design.md`
Branch: `feat/ui-styling-rework` (cut from `main`)
Expected version bump at release: **minor (0.16.0)**  -  canonical source
`src-tauri/tauri.conf.json` -> `version`, sync targets `package.json` and
`src-tauri/Cargo.toml` (bumped by the documenter at close-out, not in these
tasks).

Verification gates for every task: `npm test` (Vitest, jsdom  -  asserts class/id
contracts, not computed styles) and `npm run build` (tsc + Vite build, fails on
bad CSS syntax). Backend untouched; `cd src-tauri && cargo test` runs once at
the end as a smoke check.

Hard rules for all tasks (from the spec's constraints section):

- Never rename or remove ids/classes that tests query: `#packageDialog`,
  `#pkgStatus`, `#pkgTable` (rows are counted as direct children  -  one row
  element per package, no wrapper), `#pkgAddForm`, `#pkgUrl`, `#pkgNamespace`,
  `#pkgPullAll`, `.pkg-pull`, `.pkg-remove`, `.theme-row`, `.theme-swatch`
  (exactly 6 per row), preview-zoom child order and classes,
  `#preview > #preview-error`, `.tree-row`, `.tree-children`, `[data-path]`,
  `#sb-msg`.
- Do not touch theme JSON format, the 26 `COLOR_KEYS`, the 8 `--tok-*` vars,
  the `--flash-bg`/`--overlay-hover` derivation, or `.typst-page`'s hardcoded
  `background: #fff`.
- Dialog markup stays static in `index.html`; handlers stay property-assigned
  (`btn.onclick`, `dlg.onclose`). Never convert to dynamic construction.
- Package manager keeps exactly its 5 existing actions. No new features.
- All new UI colors derive from the existing 26 vars via `color-mix()` (plus
  one TS-derived `--accent-contrast`). No new hex literals for colors.

`src/styles.css` is a single 684-line stylesheet; tasks that touch it are
serialized via `Depends:`. Tasks 1–3 are parallel-safe (disjoint files).

---

### Task 1: Design tokens, button system, dialog chrome, dialog form fields

**Files:**
- Modify: `src/styles.css` (`:root` block lines 1–40, dialog block lines 104–121, end of file)
- Modify: `index.html` (class attributes on dialog buttons, lines 22–122)

**Depends:** none

**Interfaces:**
- Consumes: none.
- Produces: CSS classes `.btn`, `.btn.primary`, `.btn.danger`, `.btn.small`;
  static tokens `--radius-s/m/l`, `--shadow-1/2`, `--dur`;
  dialogs render with padding/backdrop/styled headers. Task 2 produces the
  `--accent-contrast` var this task's `.btn.primary` references (safe if it
  lands in the same wave: unset var falls back to inherited color; final state
  is correct once both land).

- [ ] **Step 1: Add non-color design tokens to `:root`**

In `src/styles.css`, extend the existing `:root` block (the light fallback
palette, lines 1–40) with:

```css
  /* non-color design tokens */
  --radius-s: 4px;
  --radius-m: 6px;
  --radius-l: 8px;
  --shadow-1: 0 1px 2px rgba(0, 0, 0, 0.06);
  --shadow-2: 0 12px 32px rgba(0, 0, 0, 0.22);
  --dur: 120ms;
```

- [ ] **Step 2: Replace the dialog chrome block**

Replace the current dialog rules (lines 104–121):

```css
dialog {
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  font-size: 14px;
  min-width: 320px;
  background: var(--bg);
  color: var(--fg);
}
.dlg-buttons {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 12px;
}
.dlg-buttons button {
  padding: 4px 14px;
}
```

with:

```css
dialog {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-l);
  box-shadow: var(--shadow-2);
  color: var(--fg);
  font-size: 14px;
  max-width: min(92vw, 640px);
  min-width: 320px;
  padding: 20px 22px;
}
dialog::backdrop {
  background: rgba(0, 0, 0, 0.4);
}
dialog h3 {
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 12px;
}
.dlg-buttons {
  border-top: 1px solid var(--border);
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 16px;
  padding-top: 14px;
}
```

(The old `.dlg-buttons button { padding: 4px 14px; }` rule is deleted  -  all
dialog buttons get the `.btn` class in Step 4.)

- [ ] **Step 3: Add the shared button, ghost-button, and form-field styles**

Append a new `/* ---- shared controls ---- */` section at the end of
`styles.css`:

```css
/* ---- shared controls ---- */
.btn {
  background: var(--panel-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  color: var(--fg);
  cursor: pointer;
  font: inherit;
  padding: 5px 14px;
  transition:
    background-color var(--dur),
    border-color var(--dur),
    box-shadow var(--dur),
    color var(--dur);
}
.btn:hover:not(:disabled) {
  background: var(--hover-bg);
  border-color: color-mix(in srgb, var(--border) 60%, var(--fg));
}
.btn:active:not(:disabled) {
  background: color-mix(in srgb, var(--hover-bg) 70%, var(--border));
}
.btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-contrast);
}
.btn.primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 88%, var(--fg));
}
.btn.primary:active:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 78%, var(--fg));
}

.btn.danger {
  background: transparent;
  border-color: transparent;
  color: var(--err-fg);
}
.btn.danger:hover:not(:disabled) {
  background: var(--err-bg);
  border-color: var(--err-border);
}
.btn.danger:active:not(:disabled) {
  background: color-mix(in srgb, var(--err-bg) 80%, var(--err-border));
}
.btn.danger[data-armed="true"] {
  background: var(--err-bg);
  border-color: var(--err-border);
  color: var(--err-fg);
  font-weight: 600;
}

.btn.small {
  font-size: 12px;
  padding: 2px 10px;
}

dialog input[type="text"],
dialog input[type="number"],
dialog select {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  color: var(--fg);
  font: inherit;
  padding: 5px 8px;
}
dialog input:focus-visible,
dialog select:focus-visible {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 12%, transparent);
  outline: none;
}
dialog input::placeholder {
  color: var(--fg-muted);
}

@media (prefers-reduced-motion: reduce) {
  .btn {
    transition: none;
  }
}
```

- [ ] **Step 4: Add button classes to every static dialog button in `index.html`**

Read `index.html` lines 22–122 (all seven `<dialog>` elements). Add classes
by role, keeping every existing `id` and attribute exactly as-is (append to
the class attribute when one already exists; never remove
`type="submit"`/`type="button"`):

| Dialog | Button | Class |
|---|---|---|
| `savePrompt` | the save action | `btn primary` |
| `savePrompt` | discard action | `btn danger` |
| `savePrompt` | cancel action | `btn` |
| `errorBox` | OK | `btn primary` |
| `confirmBox` | yes/confirm action | `btn primary` |
| `confirmBox` | no/cancel action | `btn` |
| `fontDialog` | OK/apply | `btn primary` |
| `fontDialog` | Cancel | `btn` |
| `themeDialog` | `btnThemeNew`, `btnThemeImport`, `btnThemeEdit`, `btnThemeExport` | `btn` |
| `themeDialog` | `btnThemeDelete` | `btn danger` |
| `themeDialog` | `btnThemeOk` | `btn primary` |
| `themeDialog` | `btnThemeCancel` | `btn` |
| `themeEditorDialog` | save action | `btn primary` |
| `themeEditorDialog` | cancel action | `btn` |
| `packageDialog` | `pkgAddForm` submit ("Add") | `btn primary` |
| `packageDialog` | `pkgPullAll` | `btn` |
| `packageDialog` | `pkgClose` | `btn` |

The row buttons that `packages.ts` builds at runtime (`.pkg-pull`,
`.pkg-remove`) are Task 5  -  do not touch them here. Example of the target
state for the package dialog form (current markup shown in the spec):

```html
<form id="pkgAddForm" class="pkg-add" autocomplete="off">
  <input id="pkgUrl" type="text" placeholder="Git URL" aria-label="Git URL" />
  <input id="pkgNamespace" type="text" value="local" aria-label="Namespace" />
  <button type="submit" class="btn primary">Add</button>
</form>
```

- [ ] **Step 5: Verify and commit**

Run: `npm test`  -  Expected: all pass (no test asserts on these classes; the
class-contract selectors are unchanged).
Run: `npm run build`  -  Expected: clean build.

```bash
git add src/styles.css index.html
git commit -m "feat(ui): add design tokens and shared dialog control chrome"
```

---

### Task 2: `--accent-contrast` derived var for primary buttons

**Files:**
- Modify: `src/themes.ts` (derived-var block near lines 199–216)
- Test: `src/__tests__/themes-apply.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: none.
- Produces: `--accent-contrast` inline CSS var on
  `document.documentElement`, set by `applyTheme` to `#ffffff` or `#1a1a1a`
  depending on the theme's `accent` luminance. Consumed by Task 1's
  `.btn.primary { color: var(--accent-contrast) }`.

- [ ] **Step 1: Write the failing test**

Open `src/__tests__/themes-apply.test.ts`. It already applies `DARK_THEME`
(accent `#528bff`  -  dark accent → white contrast text) and asserts the 26
keys plus the exact derived strings `"rgba(239, 112, 121, 0.18)"` (flash)
and `"rgba(200, 204, 212, 0.1)"` (overlay). Add an assertion to the existing
apply test:

```ts
expect(document.documentElement.style.getPropertyValue("--accent-contrast")).toBe("#ffffff");
```

And add a second test (reuse the file's existing fixture-building helpers;
the theme object shape is `{ name, colors: Record<string, string> }` with all
26 keys  -  copy an existing fixture and change only `accent`):

```ts
it("derives dark contrast text for bright accents", () => {
  applyTheme({ ...LIGHT_THEME_FIXTURE, colors: { ...LIGHT_THEME_FIXTURE.colors, accent: "#ffe066" } });
  expect(document.documentElement.style.getPropertyValue("--accent-contrast")).toBe("#1a1a1a");
});
```

Adapt fixture/helper names to what the file actually imports.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- themes-apply`
Expected: FAIL  -  `--accent-contrast` is `""`.

- [ ] **Step 3: Implement the derivation**

In `src/themes.ts`, add next to the existing alpha-derivation helpers (near
line 199):

```ts
function accentContrast(hex: string): string {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const r = lin(parseInt(hex.slice(1, 3), 16) / 255);
  const g = lin(parseInt(hex.slice(3, 5), 16) / 255);
  const b = lin(parseInt(hex.slice(5, 7), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? "#1a1a1a" : "#ffffff";
}
```

In `applyTheme` (lines ~208–216, where `--flash-bg` and `--overlay-hover` are
set), add one line in the same style:

```ts
root.style.setProperty("--accent-contrast", accentContrast(colors.accent));
```

Also add `"--accent-contrast"` to the `DERIVED_KEYS` array (~line 199) so
`clearAppliedVars()` clears it together with the other derived vars.

Do not modify the flash/overlay derivations or any `COLOR_KEYS` entry.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test`  -  Expected: all suites pass, including the two
`--accent-contrast` assertions and the unchanged flash/overlay exact-string
assertions.
Run: `npm run build`  -  Expected: clean (type-checks the `themes.ts` change).

- [ ] **Step 5: Commit**

```bash
git add src/themes.ts src/__tests__/themes-apply.test.ts
git commit -m "feat(ui): derive accent contrast color for primary buttons"
```

---

### Task 3: Highlight the open file in the sidebar tree

**Files:**
- Modify: `src/tree.ts`
- Test: `src/__tests__/tree.test.ts`
- Possibly one-line wiring in the tab-activation site: `src/tabs.ts` (or wherever tab switching updates the editor; locate by grepping for the function that activates a tab).

**Depends:** none

**Interfaces:**
- Consumes: none (the `.tree-row` / `[data-path]` DOM contract already exists).
- Produces: `export function setSelectedPath(path: string | null): void` in
  `tree.ts`; rows for the active file carry the class `selected`
  (`.tree-row.selected`). Task 4's CSS styles it. The tab-switch code calls
  `setSelectedPath(tab.meta.path)` whenever the active tab changes, and
  `setSelectedPath(null)` when the last tab closes.

- [ ] **Step 1: Write the failing test**

In `src/__tests__/tree.test.ts`, reuse the existing tree-render helpers (the
file already builds rows with `.tree-row` and `[data-path]`). Add:

```ts
it("marks the open file's row as selected", () => {
  // existing helper that renders a tree from a fake folder listing
  renderTree(TREE_FIXTURE);
  setSelectedPath("/root/notes/a.md");
  const row = treeEl.querySelector('.tree-row[data-path="/root/notes/a.md"]');
  expect(row?.classList.contains("selected")).toBe(true);
  const other = treeEl.querySelector('.tree-row[data-path="/root/notes/b.md"]');
  expect(other?.classList.contains("selected")).toBe(false);
});
```

Adapt helper/fixture names to the file's actual exports. If the module keeps
the tree element internal, expose `setSelectedPath` and assert through the
same DOM handle the other tests use.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- tree`
Expected: FAIL  -  `setSelectedPath` is not exported.

- [ ] **Step 3: Implement selection tracking in `tree.ts`**

Add module state + function; toggle classes on existing rows (do not re-render
the whole tree, and do not rename `.tree-row` or `[data-path]`):

```ts
let selectedPath: string | null = null;

export function setSelectedPath(path: string | null): void {
  selectedPath = path;
  for (const row of document.querySelectorAll<HTMLElement>(".tree-row")) {
    row.classList.toggle("selected", row.dataset.path === selectedPath);
  }
}
```

Rows are rebuilt on every folder expand/collapse (`toggleDir` rebuilds rows
via `rowFor`), so the selected class must also be applied inside the existing
row-construction path (`rowFor`): `row.classList.toggle("selected",
row.dataset.path === selectedPath);`  -  otherwise the highlight is lost when
the folder containing the open file is collapsed and re-expanded.

- [ ] **Step 4: Wire tab switching**

Find where the active tab changes (the function that updates the editor
content/status bar on tab switch  -  start in `src/tabs.ts`, follow callers in
`src/main.ts`). At the point where the active tab is known, add:

```ts
setSelectedPath(active?.meta.path ?? null);
```

The tab state carries the file path as `meta.path` (`src/tabs.ts:53`).
Include the no-tabs case (pass `null`).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test`  -  Expected: all suites pass (existing tree tests still green  - 
`.tree-row` structure unchanged).
Run: `npm run build`  -  Expected: clean (type-checks the tabs/main wiring).

- [ ] **Step 6: Commit**

```bash
git add src/tree.ts src/__tests__/tree.test.ts src/tabs.ts
git commit -m "feat(ui): highlight open file in sidebar tree"
```

(Adjust the `git add` list to the files actually touched; wire-up may land in
`src/main.ts` instead of `src/tabs.ts`.)

---

### Task 4: Apply the shared system to all remaining surfaces

**Files:**
- Modify: `src/styles.css` (packages block 560–608, theme block 610–645, theme editor block 647–676, `.tab-close` 381–390, `#new-tab` ~392, `.typst-zoom button` 511–518, `.preview-error-close` 330–342, end of file)

**Depends:** Task 1

**Interfaces:**
- Consumes: `.btn`/`.btn.small`/`.btn.danger` classes and `--radius-*`/`--shadow-*`/`--dur` tokens from Task 1; `--accent-contrast` from Task 2; `.tree-row.selected` class from Task 3.
- Produces: fully styled package manager list, theme picker/editor rows, tabs, find/replace, zoom bar, error-close, scrollbars. Status variant class `err` on `.pkg-status` (used by Task 5).

- [ ] **Step 1: Restyle the package manager section**

Replace the `packages dialog` block (lines 560–608) with:

```css
/* ---- packages dialog ---- */
.pkg-status {
  color: var(--fg-muted);
  font-size: 12px;
  margin: 4px 0;
  min-height: 1.4em;
  overflow-wrap: anywhere;
}
.pkg-status.err {
  color: var(--err-fg);
}
.pkg-add {
  display: flex;
  gap: 8px;
  margin: 8px 0;
}
.pkg-add input[type="text"] {
  flex: 1;
  min-width: 0;
}
.pkg-add #pkgNamespace {
  flex: 0 0 90px;
}
.pkg-actions {
  margin: 4px 0;
}
.pkg-table {
  display: flex;
  flex-direction: column;
  margin: 4px 0;
  max-height: 40vh;
  min-width: 480px;
  overflow: auto;
  padding: 2px;
}
.pkg-row {
  align-items: center;
  border-radius: var(--radius-m);
  display: flex;
  gap: 8px;
  padding: 7px 10px;
}
.pkg-row + .pkg-row {
  border-top: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
}
.pkg-row:hover {
  background: var(--hover-bg);
}
.pkg-row .pkg-id {
  white-space: nowrap;
}
.pkg-row .pkg-origin {
  color: var(--fg-muted);
  flex: 1;
  font-size: 12px;
  min-width: 0;
  opacity: 0.8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

(`gap: 2px` on `.pkg-table` is replaced by row padding + separators; keep the
selector names and `#pkgTable` children = rows intact.)

- [ ] **Step 2: Restyle the theme dialog and editor sections**

Replace the theme dialog block (610–645) with:

```css
/* ---- theme dialog ---- */
.theme-list {
  list-style: none;
  margin: 0;
  padding: 4px;
  max-height: 40vh;
  overflow-y: auto;
  min-width: 320px;
}
.theme-row {
  align-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius-m);
  cursor: pointer;
  display: flex;
  gap: 12px;
  justify-content: space-between;
  padding: 8px 10px;
}
.theme-row:hover {
  background: var(--hover-bg);
}
.theme-row.selected {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  border-color: var(--accent);
}
.theme-row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.theme-row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.theme-swatches {
  display: inline-flex;
  flex-shrink: 0;
  gap: 3px;
}
.theme-swatch {
  border: 1px solid var(--border);
  border-radius: var(--radius-s);
  box-shadow: var(--shadow-1);
  display: inline-block;
  height: 16px;
  width: 16px;
}
```

For the theme editor block (647–676), replace the block with:

```css
/* ---- theme editor ---- */
#themeEditorDialog fieldset {
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  display: grid;
  gap: 6px 10px;
  grid-template-columns: repeat(3, 1fr);
  margin: 8px 0;
  max-height: 45vh;
  overflow-y: auto;
  padding: 8px 12px;
}
#themeEditorDialog fieldset legend {
  color: var(--fg-muted);
  font-size: 12px;
}
#themeEditorDialog fieldset label {
  align-items: center;
  display: flex;
  font-size: 12px;
  gap: 6px;
  justify-content: space-between;
}
#themeEditorDialog input[type="color"] {
  background: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-s);
  height: 20px;
  padding: 0;
  width: 32px;
}
#themeEditorDialog input[type="color"]:hover {
  border-color: color-mix(in srgb, var(--border) 60%, var(--fg));
}
```

(The existing per-fieldset scrolling is kept  -  each fieldset stays its own
scroll region.)

- [ ] **Step 3: Unify the transparent icon buttons**

The transparent-button pattern is copy-pasted four times with drift:
`.tab-close` (381–390), `#new-tab` (~392), `.typst-zoom button` (511–518),
`.preview-error-close` (330–342). In each of the four rules, delete their
individual `background`/`border`/`border-radius` declarations and keep the
per-surface color and typography declarations (e.g. `.tab-close`'s
`color: var(--fg-muted)` and `font-size: 14px` stay local  -  the shared rule
must not clobber them). Add one shared rule:

```css
/* ---- shared ghost buttons (tabs, zoom bar, error close) ---- */
#new-tab,
.tab-close,
.typst-zoom button,
.preview-error-close {
  background: transparent;
  border: none;
  border-radius: var(--radius-s);
  cursor: pointer;
}
#new-tab:hover,
.tab-close:hover,
.typst-zoom button:hover,
.preview-error-close:hover {
  background: var(--hover-bg);
}
```

This also fixes `.tab-close:hover` which today uses `var(--border)` as a
background while every other control hovers with `var(--hover-bg)`. Keep the
zoom bar's sticky position, `z-index: 4`, and its `margin: 0 -16px` negative
margins exactly as they are; keep the error bar's `z-index: 5`.

- [ ] **Step 4: Style find/replace panel controls**

Add (CodeMirror's find/replace panels live under `.cm-panel`):

```css
/* ---- find/replace panel ---- */
.cm-panel input {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  padding: 3px 8px;
}
.cm-panel input:focus-visible {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 12%, transparent);
  outline: none;
}
.cm-panel button {
  background: var(--panel-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-m);
  color: var(--fg);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  padding: 3px 10px;
}
.cm-panel button:hover {
  background: var(--hover-bg);
}
```

- [ ] **Step 5: Style the tree selected state and scrollbars; extend reduced-motion**

Add:

```css
/* ---- tree selection ---- */
.tree-row.selected {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  box-shadow: inset 2px 0 0 var(--accent);
}

/* ---- slim scrollbars ---- */
::-webkit-scrollbar {
  height: 10px;
  width: 10px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--fg) 28%, transparent);
  border-radius: var(--radius-s);
}
::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--fg) 40%, transparent);
}
```

(Transitions exist only on `.btn`, which Task 1's reduced-motion rule already
covers.) Do not touch `.typst-page`'s `background: #fff`.

- [ ] **Step 6: Verify and commit**

Run: `npm test`  -  Expected: all pass (class/id contracts untouched;
`preview-zoom.test.ts` child-order assertions unaffected).
Run: `npm run build`  -  Expected: clean.

```bash
git add src/styles.css
git commit -m "feat(ui): restyle lists, tabs, panels, and scrollbars"
```

---

### Task 5: Package manager rows and status messages

**Files:**
- Modify: `src/packages.ts` (row construction ~lines 64–102, status line updates, arm/confirm logic ~128–135)

**Depends:** Task 4

**Interfaces:**
- Consumes: `.btn`, `.btn.small`, `.btn.danger` classes (Task 1);
  `.pkg-status.err` variant class (Task 4); the existing
  `button[data-armed="true"]` attribute mechanism.
- Produces: row buttons rendered with `class="pkg-pull btn small"` and
  `class="pkg-remove btn small danger"`; status line toggles `err` class on
  error messages.

- [ ] **Step 1: Add classes to the row buttons**

In `renderRows` (~packages.ts:64–102), wherever the two row buttons are
created, keep the `.pkg-pull` / `.pkg-remove` classes (tests query them) and
append the shared classes. The buttons keep their existing text, type, and
click handlers:

```ts
pullBtn.className = "pkg-pull btn small";
removeBtn.className = "pkg-remove btn small danger";
```

Adapt to the actual variable names in the file. Do not change the row
structure (`#pkgTable` children must stay exactly one element per package),
the arm/confirm text swap, or any command logic.

- [ ] **Step 2: Mark error status messages**

Find where `#pkgStatus` text is set (a status/message assignment fed by
command results). Route errors through the variant:

```ts
function setStatus(message: string, isError = false): void {
  statusEl.textContent = message;
  statusEl.classList.toggle("err", isError);
}
```

Call sites: failure paths (add/pull/remove errors, load errors) pass `true`;
progress/success/info messages default to `false`. Clearing the status
(`""`) keeps `isError` defaulting to `false`. Adapt to the file's actual
status-writing code  -  the requirement is: text that reports a failure renders
with the `err` class, everything else without.

- [ ] **Step 3: Verify and commit**

Run: `npm test`  -  Expected: all pass. `packages.test.ts` queries `.pkg-pull`
and `.pkg-remove` via `querySelector`  -  class-list changes keep those
matches working; `#pkgTable.children` counts stay one-per-package.
Run: `npm run build`  -  Expected: clean.

```bash
git add src/packages.ts
git commit -m "feat(ui): style package manager rows and status messages"
```

---

### Task 6: Changelog, README, full verification

**Files:**
- Modify: `CHANGELOG.md` (new `[Unreleased]` section at the top)
- Modify: `README.md` (only if its UI description went stale)

**Depends:** Task 1, Task 2, Task 3, Task 4, Task 5

**Interfaces:**
- Consumes: the finished state of Tasks 1–5.
- Produces: changelog entry documenting the rework; release-ready branch.

- [ ] **Step 1: Add the changelog entry**

At the top of `CHANGELOG.md` (Keep a Changelog 1.1.0  -  check the file's
existing heading style and match it; if an `[Unreleased]` section already
exists, extend it instead of duplicating):

```markdown
## [Unreleased]
### Added
- The open file is highlighted in the sidebar file tree.
### Changed
- App-wide visual refresh: shared button, form field, and list-row styling
  with hover, focus, and active states across all dialogs, the Typst package
  manager, the theme picker and editor, tabs, the find/replace panel, and the
  preview zoom bar; dimmed dialog backdrop, styled dialog headers, and slim
  scrollbars.
```

- [ ] **Step 2: Touch up the README if stale**

Grep `README.md` for descriptions of the dialogs or UI look ("package",
"theme", "dialog"). Update only sentences that now describe the old look.
If the README does not describe dialog styling, leave it untouched.

- [ ] **Step 3: Full verification**

Run: `npm test`  -  Expected: all suites pass.
Run: `npm run build`  -  Expected: clean build, no TS errors.
Run: `cd src-tauri && cargo test`  -  Expected: pass (backend untouched; smoke
check).

- [ ] **Step 4: Commit**

```bash
git add CHANGELOG.md README.md
git commit -m "docs: record styling rework in changelog"
```
