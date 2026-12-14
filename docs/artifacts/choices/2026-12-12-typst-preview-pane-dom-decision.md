# Preview pane DOM: `.typst-doc` nesting, TS-built chrome, `typst-preview` class scope

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-plan.md (Tasks 4 and 5), 2026-12-12-typst-webui-parity-report.md (Dispatch Log, Task 4 blocker)

## Choice

Typst pages render as `#preview > .typst-doc > .typst-page > svg`. The error bar stays the first child of `#preview` (choice 2026-11-09) and the zoom bar is its last child; both are built in TypeScript with `createElement`, invalidated by `pane.innerHTML` replacement via the `isConnected` check, and lazily recreated. `index.html` is unchanged: the 2026-11-09 error-bar pattern is reused for the zoom bar. The flex column layout is scoped by a `typst-preview` class that the typst render path adds and the markdown/CSV paths remove, and the rule is written as `#preview.typst-preview:not([hidden])`. The `:not([hidden])` guard exists because `#preview.typst-preview { display: flex }` and `#preview[hidden] { display: none }` have equal specificity, so the later flex rule would win and a hidden pane would stay visible; this exact regression was caught by the Task 4 review and fixed via amend.

## Alternatives rejected

- index.html surgery (a wrapper column or a zoom-bar container): moving width/border/padding rules, fixing the `#preview-handle:has(+ #preview[hidden])` splitter selector, updating test fixtures; churn for the same visible result.
- Unscoped `#preview { display: flex }`: breaks the markdown and CSV pane layout.
- `!important` on the hidden rule: papering over the specificity collision instead of resolving it.

## Carried constraint

Any new preview chrome must follow the TS-built, `isConnected`-invalidated, lazily-recreated pattern, and any `#preview` layout rule must be scoped by the `typst-preview` class and guarded with `:not([hidden])`.

## Revisit when

The markdown preview gains its own chrome (then generalize the class scoping), or index.html gains a real preview column (then this structure is superseded).

Superseded in part 2026-12-14: the zoom bar is now the first content child of
`#preview` (after the error bar), prepended so a sticky top strip can pin;
every other clause (TS-built, `isConnected` invalidated, lazily recreated, no
`index.html` change) is unchanged. Source:
docs/artifacts/features/preview-zoom-bar/2026-12-14-preview-zoom-bar-design.md.
