# Parse-throw fallback stays in the markdown adapter, using schets' escapeHtml

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §5.3 + §4.1, 2026-12-15-schets-migration-plan.md Task 3, 2026-12-15-schets-migration-report.md

## Choice

`src/markdown.ts` keeps the parse-throw fallback: `renderMarkdown` wraps `renderer.renderMarkdown(text)` in try/catch and answers a crash with `<pre>${escapeHtml(text)}</pre>`, so the preview never blanks on a marked parse error. The escaping itself is imported from `schets/grammar`; no escaping logic forks klad-side. The fallback is klad app-level error policy (host tolerance), not grammar, so it lives in the host adapter rather than in schets. It deliberately has no test, matching the pre-migration `src/render.ts` fallback's untested status (no input is known to crash the parser).

## Alternatives rejected

- Dropping the fallback: rejected - a parse crash would blank the preview pane.
- Forking an escaping helper locally: rejected - `escapeHtml` comes from `schets/grammar`, one escape implementation.
- Pushing the fallback into schets: rejected - it is host error policy; schets' API deliberately surfaces throws to the caller.

## Revisit when

- schets grows a safe-render option or documents non-throwing behavior: the catch may become dead and can be dropped.
- A reproducible parse-crash input appears: add the missing test then (it stays untested only because no input is known to crash).
