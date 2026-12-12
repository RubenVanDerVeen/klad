# Jump offsets are UTF-8 bytes across the IPC boundary

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (textpos.ts), 2026-12-12-typst-webui-parity-report.md

## Choice

Source positions crossing the jump IPC boundary are UTF-8 byte offsets in the exact buffer text sent to `compile_typst`. `src/textpos.ts` converts both directions: `posToUtf8` (TextEncoder over the sliced prefix) from CodeMirror's UTF-16 code-unit offsets, and a hand-rolled surrogate-aware `utf8ToPos` that clamps past-the-end bytes and lands mid-surrogate-pair bytes on the pair start. Editor buffers are LF-normalized and travel verbatim to the backend, so byte offsets are stable identifiers on both sides of the boundary.

## Alternatives rejected

- Line/column pairs: fragile against line-ending and tab drift between frontend and backend representations.
- UTF-16 offsets in Rust: typst `Source` positions are UTF-8; every Rust call site would convert anyway.
- Recompiling to validate offsets on jump: latency and races for no correctness gain.

## Carried constraint

The dirty-buffer overlay (choice 2026-09-30) means the cached world's text equals the tab buffer text, so jump bytes stay meaningful between compile and click. Offsets may drift if the buffer changes mid-flight; accepted (typst.app tolerates the same).

## Revisit when

The buffer normalization contract changes (offsets would need re-derivation), or typst's position API changes shape (spans instead of byte offsets).
