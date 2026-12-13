# Plan: Preview and editor polish fixes (post v0.10.0)

Spec: docs/artifacts/features/preview-editor-fixes/2026-12-13-preview-editor-fixes-design.md
Branch: `fix/preview-editor-polish` (cut from `main`). Frontend-only changes; no Rust, no IPC, no settings schema.
Versioning: canonical source `src-tauri/tauri.conf.json` -> `version` (AGENTS.md declares it). Expected bump for this work: **patch** (0.10.0 -> 0.10.1), applied at release close-out by the documenter/shipper, not in this task.
All fixes are one logical polish batch per user request ("fix commit"); the task ends with a single commit.

## File structure

- Modify: `src/highlight.ts` - add `typstHighlightDecorations` ViewPlugin (hash color, call-position field access) + pure helpers.
- Create: `src/wrapindent.ts` - `wrapIndentExtension` StateField + `indentColumns` helper.
- Modify: `src/editor.ts` - register `activeLineGutter()`, `typstHighlightDecorations`, bundle `wrapIndentExtension` into `wrapCompartment`.
- Modify: `src/preview.ts` - drag-pan with click suppression, export `dragThresholdExceeded`.
- Modify: `src/styles.css` - active gutter rules, `.typst-doc`/`.typst-page` centering fix, grab/grabbing cursors.
- Test: `src/__tests__/highlight-decorations.test.ts`, `src/__tests__/wrapindent.test.ts`, `src/__tests__/preview-pan.test.ts`.

Task granularity note: all fixes share `src/styles.css` and land as one commit, so they are one task (parallel readiness rule: overlapping Files must merge).

## Verification commands (from AGENTS.md)

- `npm test` (frontend suite, currently 168 passing)
- `npx tsc --noEmit`
- `cd src-tauri && cargo test` (backend sanity; untouched, should stay 29 passing)

---

### Task 1: Highlight parity, zoom pan/scroll reach, active gutter, wrap indent

**Files:**
- Modify: `src/highlight.ts`
- Create: `src/wrapindent.ts`
- Modify: `src/editor.ts`
- Modify: `src/preview.ts`
- Modify: `src/styles.css`
- Test: `src/__tests__/highlight-decorations.test.ts`
- Test: `src/__tests__/wrapindent.test.ts`
- Test: `src/__tests__/preview-pan.test.ts`

**Depends:** none

**Interfaces:**
- Consumes: existing `highlightStyle` export in `src/highlight.ts`; `wrapCompartment` and `setWrap` in `src/editor.ts`; `onPreviewClick`/`initPreviewInteractions` in `src/preview.ts`; `--tok-keyword` / `--tok-function` CSS vars in `src/styles.css`; `typst_lezer` grammar kinds `Hash`, `FieldAccess`, `Ident`, `Args` and keyword kinds (`Let`, `Set`, `Show`, `Context`, `If`, `Else`, `For`, `In`, `While`, `Import`, `Include`, `Return`, `Break`, `Continue`, `Not`, `And`, `Or`, `None`, `Auto`, `As`) from `codemirror-lang-typst/lezer`.
- Produces: `typstHighlightDecorations: Extension` (src/highlight.ts), `hashColorFor(name: string | undefined): string`, `fieldAccessColor(name: string | undefined): string | null` (src/highlight.ts), `wrapIndentExtension: Extension` and `indentColumns(text: string, tabSize: number): number` (src/wrapindent.ts), `dragThresholdExceeded(dx: number, dy: number, threshold?: number): boolean` (src/preview.ts). No existing exported signature changes.

- [ ] **Step 1: Write failing tests for the pure helpers**

Create `src/__tests__/highlight-decorations.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { fieldAccessColor, hashColorFor } from "../highlight";

describe("hashColorFor", () => {
  it("returns the keyword color when a keyword kind follows the hash", () => {
    expect(hashColorFor("Let")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Set")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Show")).toBe("var(--tok-keyword)");
    expect(hashColorFor("For")).toBe("var(--tok-keyword)");
    expect(hashColorFor("Import")).toBe("var(--tok-keyword)");
  });

  it("returns the function color for anything else, including no node", () => {
    expect(hashColorFor("FuncCall")).toBe("var(--tok-function)");
    expect(hashColorFor("LineComment")).toBe("var(--tok-function)");
    expect(hashColorFor(undefined)).toBe("var(--tok-function)");
  });
});

describe("fieldAccessColor", () => {
  it("returns the function color when Args (a call paren) follows the ident", () => {
    expect(fieldAccessColor("Args")).toBe("var(--tok-function)");
  });

  it("returns null for plain field reads, operators, and end of input", () => {
    expect(fieldAccessColor("Plus")).toBeNull();
    expect(fieldAccessColor("FieldAccess")).toBeNull();
    expect(fieldAccessColor(undefined)).toBeNull();
  });
});
```

Create `src/__tests__/wrapindent.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { indentColumns } from "../wrapindent";

describe("indentColumns", () => {
  it("counts leading spaces", () => {
    expect(indentColumns("  hello", 4)).toBe(2);
  });

  it("expands tabs to tabSize columns", () => {
    expect(indentColumns("\t\tfoo", 4)).toBe(8);
    expect(indentColumns("\tfoo", 2)).toBe(2);
  });

  it("mixes tabs and spaces", () => {
    expect(indentColumns(" \tx", 4)).toBe(5);
  });

  it("caps at 40 columns", () => {
    expect(indentColumns(`${" ".repeat(80)}x`, 4)).toBe(40);
  });

  it("returns 0 without leading whitespace", () => {
    expect(indentColumns("hello", 4)).toBe(0);
    expect(indentColumns("", 4)).toBe(0);
  });
});
```

Create `src/__tests__/preview-pan.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { dragThresholdExceeded } from "../preview";

describe("dragThresholdExceeded", () => {
  it("is false for small pointer jitter", () => {
    expect(dragThresholdExceeded(2, -3)).toBe(false);
    expect(dragThresholdExceeded(-4, 4)).toBe(false);
  });

  it("is true past the threshold on either axis", () => {
    expect(dragThresholdExceeded(5, 0)).toBe(true);
    expect(dragThresholdExceeded(0, -6)).toBe(true);
    expect(dragThresholdExceeded(-10, 2)).toBe(true);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/highlight-decorations.test.ts src/__tests__/wrapindent.test.ts src/__tests__/preview-pan.test.ts`
Expected: FAIL - `hashColorFor`, `fieldAccessColor`, `indentColumns`, `dragThresholdExceeded` not exported / module missing.

- [ ] **Step 3: Implement the highlight decorations plugin in `src/highlight.ts`**

Add imports at the top (keep existing ones):

```ts
import { syntaxTree } from "@codemirror/language";
import { ViewPlugin, Decoration } from "@codemirror/view";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import type { DecorationSet } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
```

Append below the existing `highlightStyle` definition:

```ts
const typstKeywordKinds = new Set([
  "Not", "And", "Or", "None", "Auto", "Let", "Set", "Show", "Context",
  "If", "Else", "For", "In", "While", "Break", "Continue", "Return",
  "Import", "Include", "As",
]);

// typst.app parity: the `#` inherits the color of what it introduces
// (keyword red for `#let`, function blue for `#figure`). Everything else
// after a hash is treated as an expression -> function color.
export function hashColorFor(name: string | undefined): string {
  return name !== undefined && typstKeywordKinds.has(name)
    ? "var(--tok-keyword)"
    : "var(--tok-function)";
}

// typst.app parity: an ident directly under a FieldAccess node gets the
// function color only when a call paren follows (node `Args` starts right
// after the ident). Plain field reads stay default-colored (null = no deco).
export function fieldAccessColor(name: string | undefined): string | null {
  return name === "Args" ? "var(--tok-function)" : null;
}

function tokenDecoration(color: string): Decoration {
  return Decoration.mark({ attributes: { style: `color:${color}` } });
}

function buildTypstDecorations(view: EditorView): DecorationSet {
  const tree = syntaxTree(view.state);
  const nameAt = new Map<number, string>();
  const hashEnds: number[] = [];
  const fieldIdents: Array<{ from: number; to: number }> = [];
  tree.iterate({
    enter(node) {
      nameAt.set(node.from, node.name);
      if (node.name === "Hash") hashEnds.push(node.to);
      if (node.name === "Ident" && node.node.parent?.name === "FieldAccess") {
        fieldIdents.push({ from: node.from, to: node.to });
      }
    },
  });
  const decorations = [];
  for (const end of hashEnds) {
    // the `#` is exactly one character: mark [end - 1, end)
    decorations.push(tokenDecoration(hashColorFor(nameAt.get(end))).range(end - 1, end));
  }
  for (const { from, to } of fieldIdents) {
    const color = fieldAccessColor(nameAt.get(to));
    if (color !== null) decorations.push(tokenDecoration(color).range(from, to));
  }
  return Decoration.set(decorations, true);
}

export const typstHighlightDecorations: Extension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildTypstDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildTypstDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
```

Notes: the plugin is registered globally and is inert for non-typst trees (markdown/CSV produce no `Hash` or `FieldAccess` node names). The typst.app rule "hash inherits the following tag" is approximated by "keyword kinds -> keyword color, everything else -> function color"; a bare `#x` variable renders its hash blue instead of default, an accepted approximation from the spec.

- [ ] **Step 4: Create `src/wrapindent.ts`**

```ts
import { EditorState, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet } from "@codemirror/view";

const MAX_INDENT_COLUMNS = 40;
const CM_LINE_PADDING_LEFT_PX = 6; // @codemirror/view base theme .cm-line padding-left

// Expanded column count of the leading whitespace of `text`.
// Spaces count 1, tabs count tabSize. Capped at MAX_INDENT_COLUMNS.
export function indentColumns(text: string, tabSize: number): number {
  let columns = 0;
  for (const ch of text) {
    if (ch === " ") columns += 1;
    else if (ch === "\t") columns += tabSize;
    else break;
  }
  return Math.min(columns, MAX_INDENT_COLUMNS);
}

function buildIndentDecorations(state: EditorState): DecorationSet {
  const entries = [];
  const tabSize = state.tabSize;
  for (let i = 1; i <= state.doc.lines; i += 1) {
    const line = state.doc.line(i);
    const columns = indentColumns(line.text, tabSize);
    if (columns === 0) continue;
    if (line.text.trim().length === 0) continue; // blank lines: nothing to align
    const deco = Decoration.line({
      attributes: {
        style: `padding-left:calc(${CM_LINE_PADDING_LEFT_PX}px + ${columns}ch); text-indent:-${columns}ch`,
      },
    });
    entries.push(deco.range(line.from));
  }
  return Decoration.set(entries, true);
}

export const wrapIndentExtension = StateField.define<DecorationSet>({
  create: buildIndentDecorations,
  update(value, tr) {
    return tr.docChanged || tr.reconfigured
      ? buildIndentDecorations(tr.state)
      : value;
  },
});
```

Notes: `ch` is exact in the monospace editor font, so no pixel measurement is needed. `text-indent` applies only to the first visual row of the line, pulling it back over the padding; wrapped rows start at `6px + indent`. The base `.cm-line` left padding is `6px` in `@codemirror/view` 6.43.6 (`padding: 0 2px 0 6px`), so `CM_LINE_PADDING_LEFT_PX` keeps decorated and undecorated lines on the same origin. The style is inlined on the decoration: no class, no CSS var, no theme rule.

- [ ] **Step 5: Wire the editor in `src/editor.ts`**

Add to the `@codemirror/view` import: `activeLineGutter` (it already imports `EditorView` and others from that module - extend the existing import list rather than adding a second import from the same module).

Add new imports:

```ts
import { typstHighlightDecorations } from "./highlight";
import { wrapIndentExtension } from "./wrapindent";
```

In the `extensions` array: change `lineNumbers(),` to `lineNumbers(), activeLineGutter(),`.

After `flashField,` add:

```ts
    typstHighlightDecorations,
```

Change the wrap compartment setup. Current code at `src/editor.ts:93`:

```ts
    wrapCompartment.of(initialWrap ? EditorView.lineWrapping : []),
```

becomes:

```ts
    wrapCompartment.of(
      initialWrap ? [EditorView.lineWrapping, wrapIndentExtension] : [],
    ),
```

In `setWrap` (`src/editor.ts:115-119`), change the enabled branch the same way:

```ts
export function setWrap(enabled: boolean): void {
  editorRef?.dispatch({
    effects: wrapCompartment.reconfigure(
      enabled ? [EditorView.lineWrapping, wrapIndentExtension] : [],
    ),
  });
}
```

(Keep whatever exact shape `setWrap` currently has; only the enabled-branch value changes to the array form.)

With wrap off, a line has one visual row and `padding-left: N + text-indent: -N` cancel out, so the decoration is a no-op; bundling keeps the wrap setting toggling both together.

- [ ] **Step 6: Preview drag-pan and click suppression in `src/preview.ts`**

Add a module-level pan state near the other preview state:

```ts
interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
  moved: boolean;
}

let panState: PanState | null = null;
let suppressNextClick = false;
```

Add the exported pure helper:

```ts
export function dragThresholdExceeded(dx: number, dy: number, threshold = 4): boolean {
  return Math.abs(dx) > threshold || Math.abs(dy) > threshold;
}
```

At the top of the existing `onPreviewClick`, add:

```ts
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
```

Add pointer handlers (module scope, next to `onPreviewWheel`):

```ts
function onPreviewPointerDown(e: PointerEvent): void {
  if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
  if (e.button !== 0) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest(".typst-zoom")) return; // zoom bar buttons stay clickable
  suppressNextClick = false;
  const el = pane();
  el.classList.remove("panning"); // clear a stale class from an aborted drag
  panState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    scrollLeft: el.scrollLeft,
    scrollTop: el.scrollTop,
    moved: false,
  };
}

function onPreviewPointerMove(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  const dx = e.clientX - panState.startX;
  const dy = e.clientY - panState.startY;
  if (!panState.moved && dragThresholdExceeded(dx, dy)) {
    panState.moved = true;
    // Capture only once it is a real drag: plain clicks must keep their
    // original target so onPreviewClick can resolve jumps via e.target.
    pane().setPointerCapture(panState.pointerId);
    pane().classList.add("panning");
  }
  if (!panState.moved) return;
  const el = pane();
  el.scrollLeft = panState.scrollLeft - dx;
  el.scrollTop = panState.scrollTop - dy;
}

function onPreviewPointerUp(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  pane().classList.remove("panning");
  suppressNextClick = panState.moved;
  panState = null;
}

// A cancel produces no follow-up click: reset without arming the click guard.
function onPreviewPointerCancel(e: PointerEvent): void {
  if (!panState || e.pointerId !== panState.pointerId) return;
  pane().classList.remove("panning");
  panState = null;
}
```

In `initPreviewInteractions` (where the existing `pane().addEventListener("click", onPreviewClick)` lives), add:

```ts
  const el = pane();
  el.addEventListener("pointerdown", onPreviewPointerDown);
  el.addEventListener("pointermove", onPreviewPointerMove);
  el.addEventListener("pointerup", onPreviewPointerUp);
  el.addEventListener("pointercancel", onPreviewPointerCancel);
```

Because `pane()` is stable for the session (the cached element is recreated after innerHTML swaps via the existing `isConnected` pattern - attach inside the existing init flow so listeners re-register alongside `onPreviewClick`; do not add a second init path).

Notes: touch (`pointerType === "touch"`) is ignored so native touch scrolling still works; two-finger trackpad scroll is native wheel scrolling and needs no code. The wheel/zoom handler at `src/preview.ts:238-242` already covers touchpad pinch (pinch arrives as ctrl+wheel); it stays as is.

- [ ] **Step 7: CSS in `src/styles.css`**

Fix the zoomed left clip. Current rules at `src/styles.css:417-424`:

```css
.typst-doc { flex: 1 0 auto; display: flex; flex-direction: column;
             align-items: center; gap: 16px; padding: 16px 0; }
```

becomes (drop `align-items: center`):

```css
.typst-doc { flex: 1 0 auto; display: flex; flex-direction: column;
             gap: 16px; padding: 16px 0; }
```

And in `.typst-page` (`src/styles.css:425-429`) add auto margins:

```css
.typst-page { position: relative; background: #fff; box-shadow: ...;
              margin-left: auto; margin-right: auto; }
```

(Keep the existing box-shadow/background values exactly; only add the two margin lines.)

Auto margins center a page that fits and collapse to 0 when it overflows, so the page's left edge lands on the wrapper's content-box left, which is scroll-reachable.

Add pan cursors after the `.typst-zoom` rules:

```css
#preview.typst-preview .typst-doc { cursor: grab; user-select: none; }
#preview.typst-preview.panning .typst-doc { cursor: grabbing; }
```

Add the active gutter rules next to the existing gutter block (`src/styles.css:349-360`):

```css
#editor .cm-activeLineGutter {
  background-color: #ececef;
  color: #3a3a40;
}
[data-theme="dark"] #editor .cm-activeLineGutter {
  background-color: #2e2e34;
  color: #d6d6dc;
}
```

(Values step up from the muted gutter grays `#fafafa/#9a9aa0` light and `#232327/#5c5c64` dark already used in that block.)

- [ ] **Step 8: Run the full frontend verification**

Run: `npm test`
Expected: all suites pass, including the 3 new test files (existing 168 stay green).

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `cd src-tauri && cargo test`
Expected: 29 passing (backend untouched sanity check).

- [ ] **Step 9: Commit the batch**

```bash
git add src/highlight.ts src/wrapindent.ts src/editor.ts src/preview.ts src/styles.css src/__tests__/highlight-decorations.test.ts src/__tests__/wrapindent.test.ts src/__tests__/preview-pan.test.ts
git commit -m "fix(ui): typst highlight parity, preview pan reach, active gutter, wrap indent"
```

One commit for the batch per user request and the single-logical-change rule.

---

## Final manual smoke checklist (no GUI in agent env - walk with `npm run tauri dev`)

1. `#let x = 1`: hash and `let` both keyword red. `#figure(...)` / `#box(...)`: hash and name both function blue.
2. `datetime.today().display()`: `today` and `display` function blue; `datetime` default; plain `x.y` read stays default.
3. Zoom past fit-width (buttons or ctrl+wheel): scroll/drag fully to the left edge of the page; nothing clipped.
4. Trackpad pinch zooms; two-finger scroll pans; mouse drag pans (grab cursor); a plain click still jumps to code; a drag ending on the page does not jump.
5. Cursor line's number is visibly highlighted in light and dark themes.
6. Wrap a long indented paragraph line: wrapped rows align at the indent column; toggle wrap off and on via the menu.
