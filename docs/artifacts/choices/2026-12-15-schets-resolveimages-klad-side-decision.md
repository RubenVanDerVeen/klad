# Image resolution stays klad-side: the post-sanitize resolveImages DOM pass

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §6 rule 4, 2026-12-15-schets-migration-plan.md Task 3, 2026-12-15-schets-migration-report.md

## Choice

klad keeps its own post-sanitize image flow: after `pane().innerHTML = renderMarkdown(text)`, `resolveImages(pane(), previewBaseDir)` (in `src/images.ts`) rewrites `img[src]` through Tauri's `convertFileSrc` against the open file's directory. schets' `resolveImageSrc` render hook is NOT used: it rewrites srcs pre-sanitize, and DOMPurify 3.4.12 strips the rewritten `asset://` custom-scheme srcs afterwards, so the hook path is unusable in the Tauri webview (recon-verified). There is no dual path: exactly one image-resolution mechanism, klad's.

## Alternatives rejected

- schets' `resolveImageSrc` hook (pre-sanitize rewrite): rejected - DOMPurify strips `asset://` srcs, verified during recon; the rewritten URLs do not survive sanitize.
- A dual-path setup (hook for some hosts, DOM pass for Tauri): rejected - spec §6 rule 4 forbids it; two paths rot.
- Moving the DOM pass into schets: rejected - `convertFileSrc` is Tauri host wiring; the host injects it, the grammar does not own it.
- `renderDocMarkdown` (the schets doc-level render API): rejected with the hook it depends on; klad's render flow stays the plain string in, HTML out, plus its own DOM pass.

## Revisit when

- DOMPurify or schets preserves custom-scheme (`asset://`) srcs through sanitize: the hook could replace the DOM pass then; verify with a test first.
- klad changes its asset pipeline (e.g. an http asset server instead of `convertFileSrc`): revisit where resolution belongs.
