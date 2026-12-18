# AI assistant: hand-written SSE parser and line diff

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

`src/ai/sse.ts` parses SSE by hand (events split on blank lines, `event:`/`data:` lines, comments ignored; JSON left to the adapters). `src/ai/diff.ts` computes the approval-dialog diff with prefix/suffix trimming plus LCS on the middle, guarded at 1500 lines per side (beyond that, one whole-file del/add pair). No `diff`/jsdiff npm package, no provider SDK, no reqwest/Tokio streaming.

## Alternatives rejected

- npm `diff`/jsdiff: house style is dependency-light (cf. 2026-09-30-workspace-arch-custom-commands, 2026-12-14-typst-package-manager-git-shell-out); ~100 guarded lines cover the review dialog's needs.
- A streaming helper library: the SSE subset needed here is two line prefixes and a blank-line split.

## Revisit when

The diff stops being good enough for review (intra-line changes, renames) or a provider protocol needs a transport the hand parser cannot express; then swap that one piece rather than the approach.
