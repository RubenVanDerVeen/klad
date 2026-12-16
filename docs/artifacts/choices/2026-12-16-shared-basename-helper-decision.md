# One basename() helper in src/document.ts, no per-module copies

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-report.md (structure-review refactor, commit 2d66b2c)

## Choice

A single exported helper owns "last path segment of a file or folder path":

```ts
/** Last path segment of a file or folder path (Windows-safe). */
export function basename(path: string): string {
  return path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
}
```

It lives in `src/document.ts` (which already owns the path-derived
`fileName`/`windowTitle` vocabulary), uses `src/tree.ts`'s exact prior
expression including the trailing-separator strip, and is imported by
`src/tree.ts` (whose private copy was removed in the same refactor) and
`src/welcome.ts` (recent-folder row names). New modules that need a
display-name-from-path use this helper instead of re-deriving the split
expression. The refactor landed during the post-plan structure review
(commit `2d66b2c`); the plan had originally specified a third private copy
inside `src/welcome.ts`.

## Alternatives rejected

- A third private copy in `src/welcome.ts` (the plan's original text):
  three copies of one expression drift apart; the structure review collapsed
  them instead.
- A new `src/paths.ts` module for one function: not enough content to
  justify a module; `document.ts` is the existing home for
  path-to-name logic.
- A dependency (node `path` semantics): stored recents mix POSIX and
  Windows separators, so both must split; the expression handles both and
  stays dependency-free.

## Revisit when

- Path handling grows real semantics (normalization, joins,
  canonicalization): promote the family to a dedicated `src/paths.ts` and
  move this entry's concern there.
- `src/document.ts` starts importing DOM or stateful code: then the helper
  moves out to keep `document.ts` pure data helpers.
