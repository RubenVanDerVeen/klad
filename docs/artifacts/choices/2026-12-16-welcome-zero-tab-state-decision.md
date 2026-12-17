# Welcome page: zero tabs is a legal state with a total activeTab(), no overlay tab

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-design.md (User-visible behavior, Non-goals, Architecture, Approaches considered), 2026-12-16-welcome-page-plan.md Task 2, 2026-12-16-welcome-page-report.md

## Choice

Zero tabs open is a legal editor state, guarded by the TypeScript compiler
rather than by an invariant comment:

- `activeTab()` in `src/main.ts` returns `RuntimeTab | undefined` instead of
  throwing "no active tab"; every call site handles `undefined` with an early
  return or optional chaining (the guard sweep over `openFontDialog`,
  `applyPreviewMode`, `jumpToCodeTarget`, `jumpToPreviewFromCursor`,
  `closeTabById`, `doSave`, `doSaveAs`, the find/replace/goToLine menu
  actions, `togglePreview`, `onThemeChanged`, and `onPackagesChanged`).
  Reintroducing an unguarded `activeTab()` call fails `npx tsc --noEmit`, so
  the guard cannot silently rot.
- The state is entered by `enterWelcomeState()` at three triggers: a fresh
  start with no saved session (`restoreSessionOrNew`), closing the last tab
  (`closeTabById`; the "Never leave the editor empty" auto-create branch is
  gone), and a restored session in which every file failed to open (guard
  added after the structure review, commit `da7e087`).
- Any path that activates a tab (`appendAndActivate`, covering New/Open,
  tree clicks, drag-drop, CLI and single-instance `openPath`) calls
  `hideWelcome()` first.
- Commands that need an active note are guarded no-ops in the welcome state,
  not crashes and not disabled menu items.

## Alternatives rejected

- An overlay over an auto-created pristine untitled tab: smaller `main.ts`
  diff and no guard sweep, but the tab bar would show an "Untitled" tab that
  does not really exist, and hiding that tab re-adds the complexity the
  overlay saved.
- Welcome on fresh start only, keeping the last-close auto-create: smallest
  diff, but two inconsistent empty behaviors (welcome at start, blank
  untitled tab after close); "no note selected" includes the post-close
  state.
- Dynamically disabling menu items while zero tabs are open: non-goal; Tauri
  menu actions are baked at construction, and guarded no-op handlers are the
  established pattern.
- Keeping `activeTab()` throwing and reasoning "cannot happen": rejected;
  the compiler is the guard, not a comment.

## Revisit when

- A call site needs real behavior in the zero-tab state beyond a no-op (for
  example an action that should create a tab): handle it explicitly at that
  site; do not make `activeTab()` partial again.
- The tab collection ever allows "tabs open but none active": the total
  `activeTab()` contract then needs a richer return shape.
