# Editor languages: bare typst Lezer grammar, plain `markdown()`, `DocKind` vocabulary

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (Approaches considered, Highlighting), 2026-12-12-typst-webui-parity-report.md

## Choice

Typst language support is the bare Lezer grammar from `codemirror-lang-typst/lezer` (`typst_lezer`), not the package's default support bundle: no folding, indent, or parse-lint support, and no second HighlightStyle, so the CSS-variable style in `src/highlight.ts` is the only style source. Markdown is plain `markdown()` with no `codeLanguages` (the package exposes no such resolver, so fenced typst blocks inside markdown stay unhighlighted). CSV and unknown kinds get no language. `DocKind` is `"typ" | "md" | "csv" | "none"`, reusing the production preview-kind values; `main.ts` maps null/absent to `"none"`. `createEditor` takes a trailing `kind: DocKind = "none"` default parameter so every existing call site kept compiling, and the language is reconfigured through a `langCompartment` wherever the preview kind is recomputed (save-as, tab switch). `lineNumbers()` ships for every tab regardless of kind.

## Alternatives rejected

- The full typst support bundle: drags in its own HighlightStyle that fights the CSS-variable palette, plus folding/indent/lint nobody asked for.
- Hand-written Lezer grammar: a maintained package tracks typst 0.15 syntax.
- tinymist/LSP for tokens: server lifecycle inside Tauri, overkill for static highlighting.
- A `codeLanguages` resolver for markdown: no such export exists in the package.

## Carried constraint

`languageExtension(kind)` / `setLanguage(view, kind)` in `src/editor.ts` are the only language entry points; `DocKind` values must stay in sync with the preview-kind values used in `main.ts` and `applyPreviewMode`.

## Revisit when

`codemirror-lang-typst` exposes a configurable support or a markdown `codeLanguages` resolver for typst, or cross-highlighting of fenced typst blocks inside markdown is requested.
