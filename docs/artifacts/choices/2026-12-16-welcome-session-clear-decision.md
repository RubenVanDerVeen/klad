# Entering the welcome state clears the saved session key

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/welcome-page/2026-12-16-welcome-page-design.md (Architecture, Wiring in src/main.ts), 2026-12-16-welcome-page-plan.md Task 2, 2026-12-16-welcome-page-report.md

## Choice

`enterWelcomeState()` in `src/main.ts` calls `clearSession()` (new in
`src/session.ts`: removes the `klad-session` localStorage key, best-effort,
never throws, the per-module storage discipline of `workspace.ts` /
`settings.ts`). Quitting with zero tabs open therefore relaunches into the
welcome state: the next boot's `loadSession()` returns null and takes the
welcome path. `parseSession` already null-normalizes a zero-entry session,
so no separate empty-session handling exists. Any path that opens a tab
later persists a fresh session as before; entering the welcome state is
session-wise identical to never having had one.

## Alternatives rejected

- Persisting an empty session (`entries: [], activeIndex: 0`) and treating
  it as "no session" at boot: works only because of the null-normalization;
  a stale key that every future boot must re-interpret is a trap.
- Keeping the last session and re-entering the welcome state at boot when
  it restored zero tabs: two code paths for one outcome; also re-opens the
  files' failure dialogs on every launch.

## Revisit when

- A multi-window or multi-profile session model ever lands: clearing the
  global key on welcome entry would then need scoping.
- Session persistence moves off localStorage: the clear travels with the
  storage module, same discipline.
