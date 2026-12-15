# Citation and wikilink chips: inherited from schets, anchors stay inert

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §5.2 (user decision 2026-12-15), 2026-12-15-schets-migration-plan.md Task 3, 2026-12-15-schets-migration-report.md

## Choice

klad accepts the citation/wikilink chip rendering baked into `schets/render` (no disable flag exists): `[local:…]`/`[web:…]`/`[session:…]` render as `a.cite` with `data-kind`/`data-id`, `[[…]]` renders as `a.wl` with `data-wl-target`. klad adds minimal chip CSS in `src/styles.css` (mono font, muted chip background, no underline) and pins the shapes with tests in `src/__tests__/markdown.test.ts`. The anchors stay inert: no `href`, no click resolution, and the `schets/wikilinks` and `schets/citations` adapters stay unused, because klad is a plain source editor with no note store to resolve against.

## Alternatives rejected

- Wiring click resolution or building a wikilink index: rejected - klad has no note store, no vault, no counterpart feature (YAGNI).
- Disabling the chips: not possible - schets bakes the extensions into the renderer (no flag), and forking the renderer to remove them would violate the one-grammar rule.
- Shipping the chips unstyled: rejected - unstyled inert anchors look like broken links; the minimal CSS keeps them readable.

## Revisit when

- klad grows inter-note navigation or a note store (e.g. workspace-scoped wikilink resolution): wire the resolution then, likely via the `schets/wikilinks`/`schets/citations` adapters, and record the wiring decision.
- schets grows a feature flag to disable the chips: revisit only if klad ever wants them off.
