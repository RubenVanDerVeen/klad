# Schets migration plan (klad)

- **Spec (binding):** `docs/artifacts/features/schets/2026-12-15-schets-migration-design.md` - hard rules live in its §6; gap decisions in §5.
- **Branch:** `feat/schets-migration`, cut from `main` (repo starts clean at `v0.13.0`). Commit hook already active (`git config core.hooksPath .githooks` - verify once after branching). **No push/merge/tag - local commits only.**
- **Version plan (AGENTS.md `### Versioning`):** canonical `src-tauri/tauri.conf.json` → **0.13.0 → 0.14.0 (minor: new 3D plot capability)**; sync targets `package.json` + `src-tauri/Cargo.toml`. Release cutting (tag `v0.14.0`, `[Unreleased]` → `[0.14.0]`) happens at ship time, user-driven - NOT in these tasks.
- **Baseline:** `npm test` = 29 files / 208 tests / 0 failed. `npm run build` = tsc strict + vite build, clean.
- **Gap-stop (spec §6 rule 1):** if a ported parity test fails with an output mismatch that is NOT one of the spec §5 sanctioned deltas → STOP the task and record a gap report. Never patch klad-side syntax, never re-baseline a test outside the spec §4.5 list.
- **Mock/payload alignment rule:** when a test mock (mermaid / function-plot / plotly) or a 3D payload doesn't match schets' actual API, align the TEST against `node_modules/schets/dist/*.js` or schets' own tests (`~/projects/Tools/schets/src/*.test.ts`, 337 cases, green) - never change `src/` to match a test.
- **Adapter budget:** the three new `src/{markdown,mermaid,plot}.ts` modules together stay ≈50 lines (budget ~100). Overflow = syntax leaking → stop and gap-report (spec §6 rule 6).

---

### Task 1: Add schets and plotly dependencies

**Files:**
- Modify: `package.json` (dependencies)
- Modify: `package-lock.json` (via npm install)

**Depends:** none

**Interfaces:**
- Consumes: nothing.
- Produces: `schets@^0.1.0` (resolves 0.1.0) and `plotly.js-gl3d-dist-min@^4.1.2` installed and importable; marked stays at `^15.0.12` until Task 3.

- [ ] **Step 1: Edit `package.json` dependencies**

Insert after the `"mermaid": "^11.17.2",` line (dependencies stay alphabetical):

```json
    "plotly.js-gl3d-dist-min": "^4.1.2",
    "schets": "^0.1.0",
```

- [ ] **Step 2: Install**

Run: `npm install`
Expected: installs `schets 0.1.0` and `plotly.js-gl3d-dist-min 4.x`; lockfile updated; **no peer warnings** (marked 15.0.12 satisfies schets' `^15.0.0 || ^18.0.0`; katex 0.18.7, dompurify 3.4.12, marked-katex-extension 5.1.13 all satisfy their ranges).

- [ ] **Step 3: Verify resolution and untouched baseline**

Run: `npm ls schets plotly.js-gl3d-dist-min marked`
Expected: `schets@0.1.0`, `plotly.js-gl3d-dist-min@4.1.x` (or newer 4.x), `marked@15.0.12`.

Run: `npm test`
Expected: 29 files / 208 tests / 0 failed (schets is not imported by any source yet).

Run: `npm run build`
Expected: clean (vite only bundles imported modules).

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json
git commit -m "build(deps): add schets and plotly.js-gl3d-dist-min"
```

---

### Task 2: Add MIT LICENSE

**Files:**
- Create: `LICENSE`
- Modify: `README.md` (License section at the end)

**Depends:** none

**Interfaces:**
- Consumes: nothing.
- Produces: repo-root `LICENSE` (MIT) + README License section. No code impact.

- [ ] **Step 1: Write `LICENSE`**

```text
MIT License

Copyright (c) 2026 Ruben van der Veen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

(Standard MIT text - matches schets' LICENSE; sole author, first commit 2026-07-16.)

- [ ] **Step 2: Add a License section to `README.md`**

Append at the end of `README.md`:

```markdown
## License

MIT - see [LICENSE](LICENSE).
```

- [ ] **Step 3: Verify no code impact and commit**

Run: `git status --porcelain`
Expected: only `LICENSE` (new) and `README.md` modified.

```bash
git add LICENSE README.md
git commit -m "docs(license): add MIT license"
```

---

### Task 3: Markdown pipeline swap (schets/render + frontmatter flag + marked 18)

**Files:**
- Create: `src/markdown.ts`
- Create: `src/__tests__/markdown.test.ts` (ported from `src/__tests__/render.test.ts`)
- Modify: `src/preview.ts` (one import line)
- Modify: `src/styles.css` (citation/wikilink chip styles)
- Modify: `package.json` + `package-lock.json` (marked `^15.0.12` → `^18.0.5`)
- Delete: `src/render.ts`, `src/__tests__/render.test.ts`

**Depends:** Task 1

**Interfaces:**
- Consumes: `schets@0.1.0` (Task 1). Exports used: `createRenderer` from `"schets/render"` - signature `createRenderer(opts?: { features?: { frontmatterTable?: boolean } }): { renderMarkdown(md: string): string }`; `escapeHtml` from `"schets/grammar"` - signature `escapeHtml(s: string): string`.
- Produces: `renderMarkdown(text: string): string` exported from `src/markdown.ts` - same name and signature as the deleted `src/render.ts` export; `src/preview.ts` imports it from `"./markdown"`.

- [ ] **Step 1: Port the test corpus (failing - module doesn't exist yet)**

```bash
cp src/__tests__/render.test.ts src/__tests__/markdown.test.ts
```

Edit `src/__tests__/markdown.test.ts`: change the import of `renderMarkdown` from `"../render"` to `"../markdown"` (line 3), and add a static import for the flag pin at the top:

```ts
import { createRenderer } from "schets/render";
```

Append this block inside the file (same style as the existing cases):

```ts
describe("schets migration pins", () => {
  it("renders frontmatter as a table only when klad enables the flag", () => {
    const md = "---\ntitle: Notes\n---\n\nBody";
    expect(renderMarkdown(md)).toContain('<table class="frontmatter">');
    const plain = createRenderer().renderMarkdown(md);
    expect(plain).not.toContain('class="frontmatter"');
  });

  it("strips the target attribute from raw anchor HTML", () => {
    const html = renderMarkdown('<a target="_blank" href="https://example.com">x</a>');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain("target=");
  });

  it("renders citation chips", () => {
    const html = renderMarkdown("see [local:foo]");
    expect(html).toContain('class="cite cite-local"');
    expect(html).toContain('data-kind="local"');
    expect(html).toContain('data-id="foo"');
  });

  it("renders wikilink chips", () => {
    const html = renderMarkdown("see [[Some Note]]");
    expect(html).toContain('class="wl"');
    expect(html).toContain('data-wl-target="Some Note"');
  });
});
```

- [ ] **Step 2: Run the ported corpus to verify it fails for the right reason**

Run: `npx vitest run src/__tests__/markdown.test.ts`
Expected: FAIL - cannot resolve `../markdown` (module does not exist yet). All 23 ported cases error on the import, not on assertions.

- [ ] **Step 3: Create `src/markdown.ts`**

```ts
// Adapter over the shared schets syntax package (public npm package).
// Grammar, math, extensions and the DOMPurify sanitize config live there;
// this file only pins klad's feature flags and error tolerance.
import { createRenderer } from "schets/render";
import { escapeHtml } from "schets/grammar";

const renderer = createRenderer({ features: { frontmatterTable: true } });

/** klad's preview survives a marked parse crash: show the raw text. */
export function renderMarkdown(text: string): string {
  try {
    return renderer.renderMarkdown(text);
  } catch {
    return `<pre>${escapeHtml(text)}</pre>`;
  }
}
```

- [ ] **Step 4: Run the ported corpus to verify it passes**

Run: `npx vitest run src/__tests__/markdown.test.ts`
Expected: PASS - 27 cases (23 ported + 4 new).

**Gap-stop:** if any of the 23 PORTED cases fails with an output mismatch → STOP (spec §6 rule 1). Recon round 2 verified byte-compatibility of every pinned shape; a mismatch means a schets behavior delta outside the spec §5 list. Record the gap in the report; do not patch `src/` and do not re-baseline the test.

- [ ] **Step 5: Swap the preview.ts import**

In `src/preview.ts`, replace:

```ts
import { renderMarkdown } from "./render";
```

with:

```ts
import { renderMarkdown } from "./markdown";
```

Nothing else in this task - `mountRichBlocks` and the md render flow stay exactly as they are (`withScrollPreserved`, `resolveImages(pane(), previewBaseDir)`, `void mountRichBlocks(pane())`); the rich-blocks swap is Task 4.

- [ ] **Step 6: Bump marked to ^18.0.5 (rides this commit - old render.ts dies in step 7, so no interim state compiles against marked 18)**

Edit `package.json`: `"marked": "^15.0.12"` → `"marked": "^18.0.5"`.
Run: `npm install`
Expected: marked 18.x installed; no peer warnings (schets peers `^15.0.0 || ^18.0.0`; marked-katex-extension 5.1.13 accepts it - hermes-console runs the same combination).

- [ ] **Step 7: Delete the superseded renderer and its tests**

```bash
git rm src/render.ts src/__tests__/render.test.ts
```

Verify nothing references them anymore:

Run: `grep -rn 'from "\./render"' src/ ; grep -rn 'require.*render' src/`
Expected: zero hits (`src/rich-blocks.ts` imports nothing from `./render` - recon-verified).

- [ ] **Step 8: Add citation/wikilink chip styles to `src/styles.css`**

Place next to the existing `.mermaid` / `.plot-error` preview rules (match their scoping prefix if they are scoped, e.g. under `#preview`):

```css
/* Citation + wikilink chips (shared schets grammar; inert anchors - klad
   has no click resolution for them). */
.cite,
.wl {
  font-family: ui-monospace, "Cascadia Code", Menlo, Consolas, monospace;
  font-size: 0.85em;
  padding: 0.05em 0.4em;
  border-radius: 4px;
  background: rgba(128, 128, 128, 0.18);
  text-decoration: none;
}
```

- [ ] **Step 9: Full gates**

Run: `npm test`
Expected: 29 files / **212 tests / 0 failed** (208 − 23 render.test.ts + 27 markdown.test.ts).

Run: `npm run build`
Expected: clean (klad's own code no longer imports marked or dompurify; plotly is not yet referenced).

- [ ] **Step 10: Commit**

```bash
git add src/markdown.ts src/__tests__/markdown.test.ts src/preview.ts src/styles.css package.json package-lock.json
git commit -m "feat(schets): render markdown via the schets package

Port the render.test.ts corpus to the schets/render adapter with the
frontmatterTable flag, inherit citation/wikilink chips from the shared
grammar, and drop the hand-rolled src/render.ts. marked 15 -> 18."
```

---

### Task 4: Rich-block swap (schets/mermaid + schets/plot, 3D via plotly, vitest inline config)

**Files:**
- Create: `src/mermaid.ts`, `src/plot.ts`
- Create: `src/__tests__/mermaid.test.ts`, `src/__tests__/plot.test.ts`
- Modify: `src/preview.ts` (rich-block import + mount calls)
- Modify: `src/styles.css` (plot chrome styles)
- Modify: `vite.config.ts` (test.server.deps.inline)
- Delete: `src/rich-blocks.ts`, `src/__tests__/rich-blocks.test.ts`

**Depends:** Task 3

**Interfaces:**
- Consumes: Task 3's `src/preview.ts` state (`renderMarkdown` from `./markdown`; md arm already ends with `resolveImages(pane(), previewBaseDir)` then `void mountRichBlocks(pane())`). schets 0.1.0 exports: `renderMermaidBlocks(root: ParentNode): Promise<void>`, `applyMermaidTheme(theme: MermaidTheme): Promise<void>`, type `MermaidTheme` from `"schets/mermaid"`; `renderPlotBlocks(root: ParentNode): Promise<void>` from `"schets/plot"` (routes `type: "surface" | "line" | "vector"` payloads to plotly internally - via `plotly.react(target, traces, layout, config)`; unknown `type` → `plot-error`).
- Produces: `src/mermaid.ts` exports `renderMermaidBlocks` and `mermaidThemeFor(dataTheme: string | null | undefined): MermaidTheme` (klad mapping: `"dark"` → `"dark"`, else `"default"`); `applyMermaidTheme(): Promise<void>` is module-internal (observer-only) with the `data-theme` MutationObserver at module scope. `src/plot.ts` exports `renderPlotBlocks`. `src/preview.ts` consumes `renderMermaidBlocks` + `renderPlotBlocks`; the tests consume `mermaidThemeFor`.

- [ ] **Step 1: Add the vitest inline config to `vite.config.ts`**

Append this `test` block to `vite.config.ts` (leave the rest of the file byte-identical - same imports, `server`, and `build` keys, with the existing src-tauri watch comment intact):

```ts
  test: {
    server: {
      // schets ships as a node_modules package; inlining it lets vitest's
      // mocker reach the lazy function-plot/mermaid/plotly imports it makes.
      deps: { inline: ["schets"] },
    },
  },
```

(Per-file `// @vitest-environment jsdom` pragmas stay - no global environment change.)

- [ ] **Step 2: Write the failing tests**

`src/__tests__/mermaid.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mermaidThemeFor, renderMermaidBlocks } from "../mermaid";

const renderMock = vi.hoisted(() =>
  vi.fn(async (_id: string, _src: string) => ({ svg: "<svg>ok</svg>" })),
);
vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), render: renderMock },
}));

describe("mermaidThemeFor", () => {
  it("maps klad themes to mermaid themes", () => {
    expect(mermaidThemeFor("dark")).toBe("dark");
    expect(mermaidThemeFor("light")).toBe("default");
    expect(mermaidThemeFor(undefined)).toBe("default");
  });
});

describe("renderMermaidBlocks (schets mount)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    renderMock.mockClear();
  });

  it("renders and stamps mermaid hosts, idempotently", async () => {
    document.body.innerHTML =
      '<div class="mermaid" data-src="graph TD; A--|edge| B">graph TD; A--|edge| B</div>';
    const host = document.body.querySelector<HTMLElement>("div.mermaid")!;
    await renderMermaidBlocks(document.body);
    expect(host.hasAttribute("data-rendered")).toBe(true);
    expect(renderMock).toHaveBeenCalled();
    renderMock.mockClear();
    await renderMermaidBlocks(document.body);
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("marks failed renders as mermaid-error with visible source", async () => {
    renderMock.mockRejectedValueOnce(new Error("boom"));
    document.body.innerHTML =
      '<div class="mermaid" data-src="graph TD; A-->B">graph TD; A-->B</div>';
    const host = document.body.querySelector<HTMLElement>("div.mermaid")!;
    await renderMermaidBlocks(document.body);
    expect(host.classList.contains("mermaid-error")).toBe(true);
    expect(host.textContent).toContain("graph TD");
  });
});
```

`src/__tests__/plot.test.ts`:

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPlotBlocks } from "../plot";

const fnPlot = vi.hoisted(() => vi.fn());
vi.mock("function-plot", () => ({ default: { __esModule: true, default: fnPlot } }));
const plotly = vi.hoisted(() => ({ react: vi.fn(async () => undefined) }));
vi.mock("plotly.js-gl3d-dist-min", () => ({ default: plotly }));

function plotHost(src: string): HTMLElement {
  const host = document.createElement("div");
  host.className = "plot";
  host.dataset.src = src;
  host.textContent = src;
  document.body.appendChild(host);
  return host;
}

describe("renderPlotBlocks (schets mount)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    fnPlot.mockClear();
    plotly.react.mockClear();
  });

  it("mounts 2D function plots", async () => {
    const host = plotHost('{"data":[{"fn":"x^2"}]}');
    await renderPlotBlocks(document.body);
    expect(fnPlot).toHaveBeenCalled();
    expect(host.hasAttribute("data-rendered")).toBe(true);
  });

  it("mounts 3D surface plots via plotly", async () => {
    const host = plotHost(
      JSON.stringify({ type: "surface", fn: "sin(x) * cos(y)", x: [-3, 3], y: [-3, 3] }),
    );
    await renderPlotBlocks(document.body);
    expect(plotly.react).toHaveBeenCalled();
    expect(host.hasAttribute("data-rendered")).toBe(true);
  });

  it("marks invalid plot JSON as plot-error", async () => {
    const host = plotHost('{"bad": 1,}');
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true);
    expect(host.textContent).toContain('"bad"');
  });

  it("errors on unknown plot types", async () => {
    const host = plotHost('{"type":"scatter3d"}');
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true);
  });

  it.skip("schets 0.1.0 gap: non-object plot JSON must render plot-error (un-skip after schets adds the object gate and klad bumps the dep)", async () => {
    const host = plotHost("[1,2]");
    await renderPlotBlocks(document.body);
    expect(host.classList.contains("plot-error")).toBe(true); // fails on schets 0.1.0 - the pinned gap (spec §5.1)
  });
});
```

Mock/payload alignment rule (preamble): if the mermaid render mock or the surface payload doesn't match schets' actual calls, read `node_modules/schets/dist/mermaid.js` / `dist/plot.js` / `dist/plot3d.js` (or schets' own tests at `~/projects/Tools/schets/src/plot.test.ts`) and align the TEST - never `src/`.

- [ ] **Step 3: Run the new tests to verify they fail for the right reason**

Run: `npx vitest run src/__tests__/mermaid.test.ts src/__tests__/plot.test.ts`
Expected: FAIL - cannot resolve `../mermaid` and `../plot`.

- [ ] **Step 4: Create `src/mermaid.ts`**

```ts
// Adapter over schets/mermaid (the shared note-syntax package). Rendering,
// idempotency and theme application live there; this file keeps klad's own
// theme decision: schets takes an explicit theme, klad reads it off
// <html data-theme>. klad's mapping keeps undefined -> "default" (schets
// inverts that default), and klad owns the data-theme observer.
import { applyMermaidTheme as apply, type MermaidTheme } from "schets/mermaid";
import { renderMermaidBlocks } from "schets/mermaid";

export { renderMermaidBlocks };

/** klad themes: only "dark" is dark; light/undefined → "default". */
export function mermaidThemeFor(dataTheme: string | null | undefined): MermaidTheme {
  return dataTheme === "dark" ? "dark" : "default";
}

/** schets takes an explicit theme; klad reads it off the document. */
async function applyMermaidTheme(): Promise<void> {
  await apply(mermaidThemeFor(document.documentElement.dataset.theme));
}

new MutationObserver(() => void applyMermaidTheme()).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
```

- [ ] **Step 5: Create `src/plot.ts`**

```ts
// Adapter over schets/plot (the shared note-syntax package). 2D
// function-plot payloads and 3D surface/line/vector payloads (plotly) are
// routed inside schets/plot; klad only installs plotly so the lazy import
// resolves.
export { renderPlotBlocks } from "schets/plot";
```

- [ ] **Step 6: Run the new tests to verify they pass**

Run: `npx vitest run src/__tests__/mermaid.test.ts src/__tests__/plot.test.ts`
Expected: PASS - 3 mermaid cases + 4 plot cases, 1 skipped (the pinned gap).

- [ ] **Step 7: Swap the preview.ts rich-block path**

In `src/preview.ts`, replace:

```ts
import { mountRichBlocks } from "./rich-blocks";
```

with:

```ts
import { renderMermaidBlocks } from "./mermaid";
import { renderPlotBlocks } from "./plot";
```

and replace the mount call:

```ts
    void mountRichBlocks(pane()); // fire-and-forget; guards detached nodes itself
```

with:

```ts
    void renderMermaidBlocks(pane()); // fire-and-forget; schets guards detached nodes
    void renderPlotBlocks(pane()); // 2D function-plot + 3D (plotly) payloads
```

(`withScrollPreserved` + `resolveImages(pane(), previewBaseDir)` stay untouched - spec §6 rules 3–4.)

- [ ] **Step 8: Delete the superseded rich-blocks module and its tests**

```bash
git rm src/rich-blocks.ts src/__tests__/rich-blocks.test.ts
```

Verify nothing references them:

Run: `grep -rniE "rich-blocks|mountRichBlocks|parsePlotSrc|CURVE_COLORS" src/ index.html`
Expected: zero hits.

- [ ] **Step 9: Add plot chrome styles to `src/styles.css`**

Port the plot chrome rules from hermes-console: `grep -rn "plot-legend" ~/projects/Hobby/hermes-console/frontend/src/` and adapt the `.plot-wrap` / `.plot-legend` / `.plot-chip` / `.plot-chip-dot` / `.plot-chip-label` / `.plot-legend-toggle` / `.plot-reset` rules to klad's styles.css conventions (place next to the existing `.plot-error` rule; adapt any color variables to klad's theme palette). If HC's rules are not directly portable, fall back to this minimal layout block:

```css
/* Plot chrome from schets/plot: wrapper, legend chips, toggle, reset. */
.plot-wrap { position: relative; }
.plot-legend { display: flex; flex-wrap: wrap; gap: 0.4em; margin-top: 0.3em; }
.plot-chip { display: inline-flex; align-items: center; gap: 0.3em; font-size: 0.85em; }
.plot-legend-toggle { cursor: pointer; user-select: none; }
.plot-reset { cursor: pointer; }
```

- [ ] **Step 10: Full gates**

Run: `npm test`
Expected: 30 files / **213 tests / 0 failed / 1 skipped** (212 − 6 rich-blocks.test.ts + 3 mermaid + 4 plot; the gate is 0 failed + exactly 1 skip).

Run: `npm run build`
Expected: clean; plotly lands as a lazy chunk (a large-chunk size warning is acceptable - it only loads when a 3D fence first renders).

- [ ] **Step 11: Commit**

```bash
git add src/mermaid.ts src/plot.ts src/__tests__/mermaid.test.ts src/__tests__/plot.test.ts src/preview.ts src/styles.css vite.config.ts
git commit -m "feat(schets): mount mermaid and 2D/3D plots via schets

One-shot mounts replace mountRichBlocks; klad keeps only the theme
mapping + data-theme observer. 3D plot fences (surface/line/vector)
render via plotly, lazy-loaded. Pin the schets 0.1.0 non-object plot
JSON gap as a skipped test. Add the vitest server.deps.inline fix so
mocks reach schets' lazy imports."
```

---

### Task 5: Catalogs + version bump 0.14.0

**Files:**
- Modify: `README.md` (Markdown-preview feature bullet)
- Modify: `CHANGELOG.md` (`[Unreleased]`)
- Modify: `AGENTS.md` (Key Facts preview line + component table row)
- Modify: `src-tauri/tauri.conf.json` (`version` → `0.14.0`)
- Modify: `package.json` (`version` → `0.14.0`)
- Modify: `src-tauri/Cargo.toml` (`[package].version` → `0.14.0`)
- Modify (possibly): `src-tauri/Cargo.lock` (via cargo test)

**Depends:** Task 3, Task 4

**Interfaces:**
- Consumes: the shipped adapter layer (Tasks 3–4) - catalog text describes that final state.
- Produces: catalogs updated, version 0.14.0 across the three sync targets. No code.

- [ ] **Step 1: Update the README Markdown-preview feature bullet**

Replace the bullet starting `Live split Markdown preview (GFM) for` with:

```markdown
- Live split Markdown preview (GFM) for `.md` files - KaTeX math (`$...$` / `$$...$$`), Mermaid diagrams, interactive 2D function plots (` ```plot `) and 3D surface/line/vector plots (` ```plot ` with `"type": "surface" | "line" | "vector"`, rendered with plotly), two-column layouts (` ```columns `), image scaling (`{N%}`), citation and wikilink chips (`[local:…]` / `[[…]]`), relative image paths resolved against the open file, and YAML frontmatter rendered as a table - all via the shared [schets](https://www.npmjs.com/package/schets) note-syntax package
```

- [ ] **Step 2: Write the CHANGELOG `[Unreleased]` section**

Replace the empty `## [Unreleased]` heading with:

```markdown
## [Unreleased]

### Added

- 3D plot fences: ` ```plot ` payloads with `"type": "surface" | "line" | "vector"` render via plotly (new `plotly.js-gl3d-dist-min` dependency, lazy-loaded).
- Citation and wikilink chips (`[local:…]`, `[web:…]`, `[[…]]`) render as part of the shared schets grammar (inert anchors - klad adds no click resolution).
- MIT license.

### Changed

- Markdown, mermaid and plot rendering now come from the shared [schets](https://www.npmjs.com/package/schets) package (one grammar with hermes-console); the hand-rolled `src/render.ts` and `src/rich-blocks.ts` are gone.
- `marked` 15 → 18.
- Sanitization now uses schets' DOMPurify allowlist; the dead `target` attribute is no longer allowed.
- Plot and mermaid error/theme semantics unified with schets (case-insensitive fence keywords, multiline `$$` display math, single-sourced plot colors, 500-entry render cache).

### Known issues

- Plot fences containing valid-but-non-object JSON (e.g. `[1,2]`) render an empty chart instead of a plot error; the object gate belongs in schets and is pinned here as a skipped test until that fix lands.
```

- [ ] **Step 3: Update AGENTS.md**

Key Facts - change the preview sentence `Markdown uses \`marked\` + \`dompurify\`;` at the start of the **Preview:** bullet to:

```markdown
Markdown/mermaid/plot rendering uses the shared `schets` package (adapters in `src/markdown.ts`, `src/mermaid.ts`, `src/plot.ts`; `marked` + `dompurify` peers);
```

Component table - add this row (after the `| Text positions | … |` row):

```markdown
| Note syntax | `src/markdown.ts`, `src/mermaid.ts`, `src/plot.ts` | Thin adapters over the `schets` package (markdown render, mermaid, 2D/3D plots) |
```

- [ ] **Step 4: Bump the version in all three sync targets**

- `src-tauri/tauri.conf.json` (canonical): `"version": "0.13.0"` → `"version": "0.14.0"`
- `package.json`: `"version": "0.13.0"` → `"version": "0.14.0"`
- `src-tauri/Cargo.toml`: `version = "0.13.0"` → `version = "0.14.0"`

- [ ] **Step 5: Full gates**

Run: `npm test`
Expected: 30 files / 213 tests / 0 failed / 1 skipped.

Run: `npm run build`
Expected: clean.

Run: `cd src-tauri && cargo test`
Expected: green (no Rust code changed; the conf version is the only Rust-side touch; Cargo.lock updates the klad package version).

Run: `grep '"version"' src-tauri/tauri.conf.json package.json && grep '^version' src-tauri/Cargo.toml`
Expected: `0.14.0` in all three.

- [ ] **Step 6: Commits (two: catalogs, then version)**

```bash
git add README.md CHANGELOG.md AGENTS.md
git commit -m "docs: catalog the schets note-syntax migration"
```

```bash
git add src-tauri/tauri.conf.json package.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore: bump version to 0.14.0"
```

---

## Post-plan (not tasks in this branch)

- **Manual smoke (user, `npm run tauri dev`):** multiline math note · frontmatter table · plain `---` hr · 2D + 3D plot fence · mermaid dark/light flip · `[local:x]` / `[[x]]` chips · relative image in a note. Contingency if dark-boot renders light mermaid: add HC's module-scope seed `void applyMermaidTheme();` to `src/mermaid.ts` (spec §11).
- **Release cutting:** tag `v0.14.0` + `[Unreleased]` → `[0.14.0]` happen at ship time (user-driven; tag push triggers `release.yml` draft release). Not part of these tasks.
- **Follow-up (separate run, schets repo):** the plot JSON object gate (spec §5.1) - then bump `schets` here and un-skip the pinned test.
