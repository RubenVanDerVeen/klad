# IPC wire field `page_sizes` is snake_case, serde verbatim

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-plan.md (Task 1 wire contract), 2026-12-12-typst-webui-parity-report.md

## Choice

`TypstResult` carries `gen: u64` and `page_sizes: Vec<PageSize>` as Rust serde emits them, snake_case, and the TypeScript mirror in `src/fileio.ts` uses the identical field names (`page_sizes`, `gen`). The spec prose wrote `pageSizes` (camelCase), but the plan's wire contract fixed `page_sizes` and the implementation follows the plan. This matches the repo rule that labels cross the Rust/TypeScript boundary verbatim (same convention as `TypstError { message, line, file }`).

## Alternatives rejected

- `#[serde(rename_all = "camelCase")]` or a per-field rename to `pageSizes`: renames one family of fields against an otherwise verbatim wire, splitting the convention for zero caller benefit.

## Carried constraint

The jump payloads follow the same rule: `JumpTarget { file, byte }`, `PagePoint { page, x, y }`, command names `typst_jump_from_click` / `typst_jump_from_cursor`. Frontend types and invoke argument keys must match the Rust serde output exactly.

## Revisit when

A repo-wide API-casing convention is adopted; then rename every wire field in one coordinated change, not one field at a time.
