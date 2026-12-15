# `target` stays out of the sanitize allowlist

- Date: 2026-12-15
- Status: active
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §6 rule 2, 2026-12-15-schets-migration-plan.md Task 3, 2026-12-15-schets-migration-report.md

## Choice

The DOMPurify ADD_ATTR union schets owns deliberately omits `target`. klad's pre-migration `SANITIZE_ATTRS` carried it, but nothing in klad ever emits `target` (marked does not, no klad code sets it, no `window.open` anywhere), so the attribute was dead flexibility; post-migration it is stripped from raw anchor HTML. The strip is pinned by a test in `src/__tests__/markdown.test.ts` (raw `<a target="_blank" href="…">` renders with `href` kept, `target=` gone). Never re-add it silently.

## Alternatives rejected

- Re-adding `target` to allow `target="_blank"` in raw HTML: rejected - dead flexibility, and it would widen the sanitize surface for no feature; the spec pins it as never-re-add.
- Allow-listing `rel` or `window.open` companions: same reasoning; nothing in klad emits them.

## Revisit when

- klad deliberately ships external-links-open-in-new-tab behavior: implement it as an explicit, tested mechanism (not a blanket `target` allowlist entry) and record a superseding decision then.
