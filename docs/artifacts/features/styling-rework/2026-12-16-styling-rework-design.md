# App styling rework  -  design

Date: 2026-12-16
Status: draft
Type: design

## Summary

App-wide visual polish for Klad, driven by two pain points: the Typst packages
manager and the themes window look "cheap and basic". The root cause is that
`src/styles.css` styles layout per surface but has **no shared control
chrome**: buttons, inputs, selects, and list rows render with native UA
defaults, no hover/focus-visible states, no transitions, no `dialog::backdrop`
rule, and unstyled `h3` headers. This design introduces a small static design
token layer plus shared component styling in the existing single stylesheet,
with all colors derived from the existing 26 theme CSS variables.

User decisions (2026-12-16):

- **Scope:** app-wide polish (dialogs, tab bar, sidebar, find/replace, zoom
  bar, status bar), not dialogs only.
- **Aesthetic:** refined flat + depth  -  flat surfaces, 1px borders, soft
  shadows, accent-filled primary buttons, hover/focus-visible/active states,
  short transitions, 6–8px radii.
- **Theme colors:** derive every new UI color from the existing 26 keys. No
  theme JSON format change.
- **Buttons:** primary / secondary / danger hierarchy.
- **Markup:** CSS-first with small tweaks; every id and class that tests query
  stays intact.

## Approaches considered

1. **Token layer + shared component styles in the existing styles.css
   (chosen).** Static non-color tokens (`--radius-*`, `--shadow-*`, `--dur`)
   at the top of `styles.css`; one `.btn` system, one form-field style, one
   list-row pattern; per-surface sections refactored to consume them. Small
   class additions in `index.html` and dialog TS. Themes gain one derived
   runtime var for accent contrast. Moderate diff, kills the inconsistency at
   the root, matches the single-stylesheet architecture in the theme-var
   decision record.
2. **In-place rule edits, no tokens.** Smallest diff, but perpetuates the
   copy-paste drift (the "transparent button" pattern already exists 3× with
   different values) and sprinkles magic numbers through 684 lines. Rejected.
3. **Full stylesheet rewrite with multi-file CSS or a utility class system.**
   Over-engineered for a 684-line single-file stylesheet and a vanilla-DOM app
   that must not adopt frameworks. Rejected (YAGNI).

## Constraints (carried from docs/artifacts/choices/)

- `2026-12-16-theme-css-var-application`: the 26 inline CSS vars are the only
  color application path; palette values live in TS; `styles.css` keeps the
  light `:root` fallback. The box model may change (this rework), but no 27th
  color key without a format decision.
- `2026-12-12-highlight-palette-css-vars`: the 8 `--tok-*` names are a fixed
  contract with `src/highlight.ts`. Untouched.
- `2026-12-16-theme-json-storage-format`: theme files are strict format-1,
  exactly 26 keys, `#rrggbb`. This rework does not touch theme files,
  validation, or the format.
- `2026-12-16-typst-paper-stays-white`: `.typst-page` background stays
  hardcoded `#fff`.
- `2026-12-16-dialog-handlers-property-assignment`: dialog markup stays
  static in `index.html` and reused; handlers stay property-assigned. No
  dynamic dialog construction.
- `2026-12-16-theme-menu-boot-wiring`: first-paint theme path stays intact;
  keep the `:root` fallback values.
- `2026-12-14-preview-zoom-bar-top-strip`: zoom bar keeps sticky position and
  `z-index: 4` below the error bar's 5; button set unchanged.
- `2026-12-14-typst-package-manager-scope`: exactly the 5 existing actions.
  This rework is visual only  -  no new package-manager features.
- Derived vars `--flash-bg` and `--overlay-hover`: keep the existing
  computation untouched (`themes-apply.test.ts` asserts exact rgba strings).

## Design

### 1. Static design tokens (styles.css `:root`)

Non-color, non-themed tokens, defined once in `styles.css` next to the light
fallback palette:

```css
--radius-s: 4px;   /* swatches, small chips, row buttons */
--radius-m: 6px;   /* buttons, inputs, list rows */
--radius-l: 8px;   /* dialogs */
--shadow-1: 0 1px 2px rgba(0, 0, 0, 0.06);
--shadow-2: 0 12px 32px rgba(0, 0, 0, 0.22);   /* dialogs */
--dur: 120ms;      /* hover/focus transitions */
```

No spacing scale: component rules keep explicit paddings, consistent within a
component. (YAGNI on a full spacing scale.)

### 2. Derived UI colors

All color derivation happens in CSS via `color-mix()`, so `themes.ts` logic
for the existing 26 keys and 2 derived vars stays untouched:

- **Accent wash (selection tint, focus ring glow):**
  `color-mix(in srgb, var(--accent) 12%, transparent)`.
- **Border emphasis (button hover/active borders):**
  `color-mix(in srgb, var(--border) 60%, var(--fg))`.
- **Subtle separators (list row dividers):**
  `color-mix(in srgb, var(--border) 55%, transparent)`.

One exception, computed in TS: **`--accent-contrast`**  -  text color for
accent-filled primary buttons. Arbitrary theme accents can be light or dark,
so CSS cannot pick a readable text color. `themes.ts` gains one derived var
following the existing `--flash-bg`/`--overlay-hover` pattern: relative
luminance of `accent`, threshold 0.55, result `#ffffff` or `#1a1a1a`. Applied
inline by `applyTheme` alongside the existing derived vars. Not stored in
theme files; not a 27th key.

### 3. Button system

One `.btn` class + modifiers, applied by adding classes in `index.html` and
dialog TS (existing ids and test-queried classes are kept, e.g.
`class="pkg-remove btn danger"`):

- **Base `.btn` (secondary):** `background: var(--panel-bg)`, 1px
  `var(--border)` border, `--radius-m`, `padding: 5px 14px`, inherited font.
  Hover: `var(--hover-bg)` bg + emphasized border. Active: pressed bg
  (`color-mix(in srgb, var(--hover-bg) 70%, var(--border))`). Focus-visible:
  `outline: 2px solid var(--accent); outline-offset: 1px`. Transition
  `background-color, border-color, box-shadow` at `--dur`.
- **`.btn.primary`:** `background: var(--accent)`,
  `color: var(--accent-contrast)`, no border tint on hover  -  hover darkens
  fill slightly (`color-mix(in srgb, var(--accent) 88%, var(--fg))`), active
  more.
- **`.btn.danger`:** quiet style  -  transparent bg, `color: var(--err-fg)`,
  border transparent. Hover: `var(--err-bg)` fill + `var(--err-border)`
  border. The packages remove button's armed state
  (`button[data-armed="true"]`, already set by `packages.ts`) fills with
  `var(--err-bg)` + solid `var(--err-border)` + `var(--err-fg)` at
  `font-weight: 600`.
- **Compact variant `.btn.small`:** `padding: 2px 10px; font-size: 12px` for
  row-internal actions (`.pkg-pull`, `.pkg-remove`, future row buttons).
- **Icon/ghost buttons** (`.tab-close`, `#new-tab`, zoom-bar buttons,
  error-close): one shared transparent-button rule replaces the 4 divergent
  copies  -  `border: none; background: transparent; border-radius:
  var(--radius-s)`, hover `var(--hover-bg)`. Per-surface color and
  typography stay local; the shared rule carries only the chrome.

### 4. Dialog chrome

- `dialog`: `border: 1px solid var(--border)`, `border-radius: var(--radius-l)`,
  `box-shadow: var(--shadow-2)`, explicit padding rhythm
  (`padding: 20px 22px`), `min-width: 320px` kept, max-width guard
  (`max-width: min(92vw, 640px)`; package dialog keeps its wider
  `min-width: 480px` via the existing `.pkg-table` rule, and the theme
  editor's 3-column fieldsets fit inside 640px).
- `dialog::backdrop`: fixed dim scrim `rgba(0, 0, 0, 0.4)` (replaces the UA
  default which is inconsistent across webviews).
- `dialog h3`: `margin: 0 0 12px`, `font-size: 16px`, `font-weight: 600`.
- `.dlg-buttons`: top separator (`border-top: 1px solid var(--border)`,
  `padding-top: 14px`, `margin-top: 16px`), existing `.dlg-spacer` keeps
  separating management actions from OK/Cancel in the theme dialog  -  no
  structural change to the button row.

### 5. Form fields

Shared rule for `dialog input[type="text"]`, `input[type="number"]`,
`select`, and find/replace panel inputs: 1px `var(--border)` border,
`--radius-m`, `padding: 5px 8px`, `background: var(--bg)`, inherited font
(fixes the UA font-family mismatch), focus: accent border +
`box-shadow: 0 0 0 2px` accent wash; `::placeholder` uses `var(--fg-muted)`.
Status-bar selects stay chromeless (toolbar controls). Theme editor color
inputs keep swatch sizing; add `border-radius: var(--radius-s)` + hover
border emphasis.

### 6. List rows

- **Packages rows (`.pkg-row`):** `padding: 7px 10px`, `--radius-m`, hover
  `var(--hover-bg)`, 1px subtle separator between rows. Row buttons get
  `.btn.small`. Status line (`.pkg-status`) gets variant classes: `err` uses
  `var(--err-fg)`; success/info stays `var(--fg-muted)`  -  currently errors and
  success render identically.
- **Theme rows (`.theme-row`):** `padding: 8px 10px`, `--radius-m`, hover
  `var(--hover-bg)`, selected = accent wash bg + 1px `var(--accent)` border
  (replaces today's `hover-bg` + 1px outline), `:focus-visible` ring (rows are
  `tabIndex=0` today with no focus style). Swatches: 16px, `--radius-s`, 1px
  border, `box-shadow: var(--shadow-1)`.
- **Tree rows (`.tree-row`):** hover already `--hover-bg`; add selected state
  for the open file: accent wash bg + left 2px accent inset, wired in
  `tree.ts` on render and tab switch (tiny addition, serves "cleaner and
  nicer" directly).

### 7. Light-touch alignment of the remaining surfaces

- **Tabs:** keep the 2px accent top strip on the active tab; inactive hover
  `var(--hover-bg)`; `.tab-close` moves to the shared ghost-button rule
  (today its hover uses `var(--border)` as a background  -  inconsistent).
- **Find/replace (CodeMirror panels):** inputs and buttons consume the shared
  field and `.btn` styles via `.cm-panel` descendant selectors.
- **Zoom bar / error bar:** keep sticky positions and stacking order; buttons
  move to the shared ghost rule with `--radius-s`.
- **Typst pages:** paper stays `#fff`; keep shadows.
- **Status bar:** unchanged apart from inheriting token-level tweaks
  (separators, muted color use).

### 8. Scrollbars and motion

- Slim webkit scrollbars inside app panes and dialog lists:
  `::-webkit-scrollbar { width: 10px; height: 10px }`, transparent track,
  thumb `color-mix(in srgb, var(--fg) 28%, transparent)` with
  `--radius-s`. Works in both WebView2 and WebKitGTK.
- `@media (prefers-reduced-motion: reduce)`: all transitions off.

## Files touched

| File | Change |
|------|--------|
| `src/styles.css` | Token layer; button/field/list/dialog systems; per-surface refactor |
| `index.html` | Add `.btn`/modifier classes to static dialog buttons (ids unchanged) |
| `src/packages.ts` | `.btn small` classes on row buttons; status variant class |
| `src/themes.ts` | + `--accent-contrast` derived var in `applyTheme` |
| `src/tree.ts` | Selected-row class wiring for the open file |
| `src/__tests__/themes-apply.test.ts` | Assert `--accent-contrast` for default light theme (`#0068b8` → `#ffffff`) |
| `CHANGELOG.md` | `[Unreleased]` entry |
| `README.md` | Screenshot-adjacent UI description touch-up if it describes dialog look |

No backend, no new Tauri commands, no capability or packaging changes, no new
dependencies.

## Test impact and rules

- Test-queried selectors that must keep working: `#packageDialog`,
  `#pkgStatus`, `#pkgTable` (rows counted as children  -  keep one row element
  per package, no wrapper), `#pkgAddForm`, `#pkgUrl`, `#pkgNamespace`,
  `#pkgPullAll`, `.pkg-pull`, `.pkg-remove`, `.theme-row`, `.theme-swatch`
  (6 per row), `SWATCH_KEYS` = 6, preview-zoom child order and classes,
  `#preview > #preview-error`, `.tree-row`, `.tree-children`, `[data-path]`,
  `#sb-msg`, tab ids, exact `--flash-bg`/`--overlay-hover` rgba strings.
- `npm test` (Vitest) and `npm run build` (type-check + Vite build) are the
  runnable verification gates. `cd src-tauri && cargo test` must stay green
  (nothing changes backend-side, so it is a smoke check).
- Final visual QA is the user's manual pass after the branch lands.

## Non-goals

- No theme JSON format change, no new theme keys, no `--tok-*` changes.
- No new package-manager or theme-dialog features (5 actions / existing
  actions only).
- No dark-mode scrim tricks on the Typst paper (stays white).
- No custom fonts, no icon font/asset pack, no animations beyond state
  transitions.
- No refactor of `styles.css` into multiple files.
