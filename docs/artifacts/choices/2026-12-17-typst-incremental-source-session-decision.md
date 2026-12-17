# Typst compile: persistent per-project Source session with incremental `Source::replace` patching

- Date: 2026-12-17
- Status: active
- Source: build session, no plan (build-agent flow)

## Choice

The preview compiler is no longer stateless per `compile_typst` call. The Tauri-managed preview state grows a `SourceSession`: `HashMap<(CompileContext, FileId), Source>`, where `CompileContext` is `Rooted(root)` or `Detached(path)` and the whole map is dropped when the context changes, so two projects can never serve each other's sources. The entry file and every import (override or disk) route through the session: identical text reuses the stored `Source` (cheap clone, no parse); changed text is patched with typst-syntax 0.15.1's public `Source::replace(&str)` (common-prefix/suffix trim internally, region reparse, full-parse fallback). A `debug_assert` and tests pin the invariant that a served source's text always equals the current input.

Per-compile reconstruction is hoisted to process globals: `Library::default()`, the per-world `FontBook` clone, and `system_packages()`. The command signature, `TypstResult` wire shape, gen semantics (success-only, monotonic), jump commands, and overrides-beat-disk are unchanged.

This supersedes the 2026-08-10 single-file design's upgrade-path clause ("compile-on-save-only toggle, not incremental compilation in the library API, which is fragile across versions"): `Source::replace` is public typst-syntax API, not library internals, and the patch-equiv-fresh tests guard version drift. It also fires the 2026-12-12 preview-cache-generation decision's revisit trigger ("incremental compilation lands") without touching that decision's cache/gen core.

## Alternatives rejected

- Keep the stateless world and only hoist the globals: the full reparse of the main file and every import stays, which is the dominant avoidable cost.
- A full LSP-style session with mtime watching and file eviction: complexity and race surface far beyond what a live preview needs.
- `comemo::evict`: not needed; comemo's default growth policy is accepted as a known tradeoff (memo keys also shift because `Source::replace` renumbers spans, so eval/layout memo hits are partial, not total).
- Session-caching package files: risk of serving stale package content; disk re-read kept (existing `ponytail:` marker).

## Revisit when

A typst upgrade changes `Source::replace` semantics (the patch-equiv-fresh tests should fail loudly); comemo's memo growth becomes a memory problem (then add periodic eviction); or package imports start dominating compile time (then add an mtime-keyed package cache).
