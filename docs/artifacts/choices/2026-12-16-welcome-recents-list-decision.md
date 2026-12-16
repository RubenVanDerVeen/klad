# Welcome recents: fresh render on every show, empty-state line, switchToRecentFolder reuse

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-design.md (User-visible behavior 5, Non-goals, Error handling), 2026-12-16-welcome-page-plan.md Task 1, 2026-12-16-welcome-page-report.md

## Choice

The welcome page's Recent folders list renders from `loadRecentFolders()` on
every `showWelcome()` call: no caching, because the MRU may have changed
since the last show (a folder opened from the tree or the File menu) and the
render is a handful of DOM nodes. Zero folders render a muted
"No recent folders" line (the File-menu empty-state precedent), not a
hidden section. A recent-folder row click reuses the existing
`switchToRecentFolder` flow in `src/main.ts` (lazy validation, prune plus
`flashStatus` on a missing folder), so the welcome page behaves exactly like
the File > Recent Folders submenu and adds no validation path of its own.
Row labels come from the shared `basename()` helper; the full path is shown
muted under the name.

## Alternatives rejected

- Caching the rendered list between shows: stale after any folder open;
  re-render per show is cheaper than invalidation bookkeeping.
- Hiding the recents section when empty: a muted line tells the user the
  feature exists and where to look once folders are opened.
- A welcome-specific existence probe (eager validation at render time):
  rejected; validation stays lazy and on-demand, per the
  2026-12-14-recent-folders-mru decision.
- A recent files list on the welcome page: explicit non-goal, already cut in
  the 2026-12-14-recent-folders-mru decision.

## Revisit when

- The recents list grows past its cap of 10 or gains pinned entries or
  icons: the flat row render may need the shared list-row pattern.
- A recent-files list becomes wanted: it was an explicit non-goal; revisit
  the spec first, then this entry.
