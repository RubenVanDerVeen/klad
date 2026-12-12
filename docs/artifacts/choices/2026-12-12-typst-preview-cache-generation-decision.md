# Preview cache keeps the last successful compile behind a generation counter

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (Approaches considered, Jump mechanics), 2026-12-12-typst-webui-parity-report.md

## Choice

`PreviewCache` (a `Mutex<Option<CachedCompile>>` managed by Tauri) stores the world and `PagedDocument` of the last successful compile plus a monotonic `gen: u64`. `compile_impl` stores on the success path only; error results return `gen: 0` and empty `page_sizes` and never reach the frontend `lastRender`, so the cache always holds the last good compile while the error bar shows the failure. Jump commands require an exact `gen` match: a stale generation returns `None` / empty (silent no-op), and the frontend also drops jump responses whose `gen` no longer matches `lastRender`. Stale clicks therefore never jump to wrong positions after a recompile.

## Alternatives rejected

- Stateless rect map in `TypstResult` (per-page text rects with byte ranges, frontend hit-testing): approximates what `typst-ide` does exactly (transforms, clips) and bloats every compile response even when the preview is hidden.
- Dedicated compile thread feeding the cache through a channel: `PreviewCache` is `Send + Sync` (asserted in code), so the thread is complexity without a payoff.
- Recompiling on each jump: latency plus races with the debounced render pipeline.

## Carried constraint

The dirty-buffer overlay (choice 2026-09-30) still applies: the cached world contains unsaved tab overrides, so byte offsets into imported files remain valid against tab buffer text. The cache is Rust-internal; no new capability or ACL entries (choice 2026-09-30 custom-command precedent).

## Revisit when

Incremental compilation or a typst.ts/WASM renderer lands (the cache shape changes), or warnings surface as results (then the error path may need its own generation so a warning render can become jumpable).
