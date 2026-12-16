# Decision index

| Date | Decision | Status | File |
|------|----------|--------|------|
| 2026-09-30 | Workspace architecture: custom commands + World branch, no fs plugin/watcher/deps | active | [2026-09-30-workspace-arch-custom-commands-decision.md](2026-09-30-workspace-arch-custom-commands-decision.md) |
| 2026-09-30 | Typst imports see unsaved buffers via compile-time overrides map | active | [2026-09-30-typst-dirty-buffer-overlay-decision.md](2026-09-30-typst-dirty-buffer-overlay-decision.md) |
| 2026-09-30 | Active tab is the Typst compile entry, no designated main file | active | [2026-09-30-typst-active-tab-entry-decision.md](2026-09-30-typst-active-tab-entry-decision.md) |
| 2026-09-30 | Workspace tree: open-on-click, lazy re-list, no watcher/CRUD | active | [2026-09-30-workspace-tree-scope-decision.md](2026-09-30-workspace-tree-scope-decision.md) |
| 2026-10-06 | Panel resize/collapse: pointer-event splitters + localStorage, no library | active | [2026-10-06-panel-resize-collapse-decision.md](2026-10-06-panel-resize-collapse-decision.md) |
| 2026-11-09 | Typst error bar: in-pane sticky bar, no wrapper column, no overlay | active | [2026-11-09-typst-error-bar-decision.md](2026-11-09-typst-error-bar-decision.md) |
| 2026-12-12 | Typst preview zoom: CSS `zoom` on `.typst-doc`, fit-width default (0 = fit), persisted | active | [2026-12-12-typst-preview-zoom-css-zoom-decision.md](2026-12-12-typst-preview-zoom-css-zoom-decision.md) |
| 2026-12-12 | IPC wire field `page_sizes` is snake_case, Rust serde verbatim | active | [2026-12-12-typst-wire-page-sizes-decision.md](2026-12-12-typst-wire-page-sizes-decision.md) |
| 2026-12-12 | Preview cache keeps the last successful compile behind a generation counter | active | [2026-12-12-typst-preview-cache-generation-decision.md](2026-12-12-typst-preview-cache-generation-decision.md) |
| 2026-12-12 | Preview pane DOM: `.typst-doc` nesting, TS-built chrome, `typst-preview` class scope | active | [2026-12-12-typst-preview-pane-dom-decision.md](2026-12-12-typst-preview-pane-dom-decision.md) |
| 2026-12-12 | Previews keep their own scroll; no editor-to-preview sync | active | [2026-12-12-preview-scroll-decoupling-decision.md](2026-12-12-preview-scroll-decoupling-decision.md) |
| 2026-12-12 | Editor languages: bare typst Lezer grammar, plain `markdown()`, `DocKind` vocabulary | active | [2026-12-12-editor-language-selection-decision.md](2026-12-12-editor-language-selection-decision.md) |
| 2026-12-12 | Highlight palette: CSS variables, typst.app light, derived dark | superseded | [2026-12-12-highlight-palette-css-vars-decision.md](2026-12-12-highlight-palette-css-vars-decision.md) |
| 2026-12-12 | Jump offsets are UTF-8 bytes across the IPC boundary | active | [2026-12-12-utf8-offsets-ipc-decision.md](2026-12-12-utf8-offsets-ipc-decision.md) |
| 2026-12-12 | Jump into an imported file opens or switches to that tab | active | [2026-12-12-typst-import-jump-tab-decision.md](2026-12-12-typst-import-jump-tab-decision.md) |
| 2026-12-14 | Typst zoom bar: sticky top strip in #preview, no wrapper column, no Rust gesture work | active | [2026-12-14-preview-zoom-bar-top-strip-decision.md](2026-12-14-preview-zoom-bar-top-strip-decision.md) |
| 2026-12-14 | Release profile: fat LTO, one codegen unit, opt-level s, panic abort; no per-crate overrides | active | [2026-12-14-release-profile-slimming-decision.md](2026-12-14-release-profile-slimming-decision.md) |
| 2026-12-14 | Typst stack is a default-on cargo feature; klad-lite builds without the preview | active | [2026-12-14-typst-cargo-feature-gate-decision.md](2026-12-14-typst-cargo-feature-gate-decision.md) |
| 2026-12-14 | Recent Folders: separate MRU storage key, live submenu rebuild, lazy prune-on-click | active | [2026-12-14-recent-folders-mru-decision.md](2026-12-14-recent-folders-mru-decision.md) |
| 2026-12-14 | Typst package manager: git via shell-out | active | [2026-12-14-typst-package-manager-git-shell-decision.md](2026-12-14-typst-package-manager-git-shell-decision.md) |
| 2026-12-14 | Typst package manager scope: five actions, version from typst.toml, no pinning or universe browsing | active | [2026-12-14-typst-package-manager-scope-decision.md](2026-12-14-typst-package-manager-scope-decision.md) |
| 2026-12-15 | Schets note-syntax adoption: markdown/mermaid/plot rendering via the shared `schets` package; 49-line adapters replace `src/render.ts` + `src/rich-blocks.ts`; one grammar, never fork; one-shot mounts, no plot3d module, marked 15 -> 18, adapter budget as the fork detector | active | [2026-12-15-schets-note-syntax-adoption-decision.md](2026-12-15-schets-note-syntax-adoption-decision.md) |
| 2026-12-15 | Schets 0.1.0 plot object-gate gap: pinned as a skipped test; the fix lands in the schets repo, then a dep bump here and an un-skip | active | [2026-12-15-schets-plot-object-gate-gap-decision.md](2026-12-15-schets-plot-object-gate-gap-decision.md) |
| 2026-12-15 | Citation/wikilink chips inherited from schets; minimal klad CSS, anchors stay inert (no click resolution, wikilinks/citations adapters unused) | active | [2026-12-15-schets-chips-inherited-inert-decision.md](2026-12-15-schets-chips-inherited-inert-decision.md) |
| 2026-12-15 | Mermaid theme stays klad-side: own `mermaidThemeFor` mapping (schets' inverted default not re-exported), module-scope data-theme observer, no module-scope seed | active | [2026-12-15-schets-mermaid-theme-klad-side-decision.md](2026-12-15-schets-mermaid-theme-klad-side-decision.md) |
| 2026-12-15 | Image resolution stays klad-side: post-sanitize `resolveImages` DOM pass (Tauri `convertFileSrc`); schets' pre-sanitize `resolveImageSrc` hook unused (DOMPurify strips `asset://`) | active | [2026-12-15-schets-resolveimages-klad-side-decision.md](2026-12-15-schets-resolveimages-klad-side-decision.md) |
| 2026-12-15 | Parse-throw fallback stays in the markdown adapter, using schets' `escapeHtml`; host error policy, untested by design | active | [2026-12-15-schets-parse-throw-fallback-decision.md](2026-12-15-schets-parse-throw-fallback-decision.md) |
| 2026-12-15 | `target` stays out of the sanitize allowlist; dead attribute stripped, pinned by test, never silently re-added | active | [2026-12-15-schets-target-out-of-sanitize-decision.md](2026-12-15-schets-target-out-of-sanitize-decision.md) |
