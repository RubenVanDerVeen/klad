# Klad: Agent Context

## Overview
- Tier: medium.

Klad is a cross-platform Notepad replacement for Windows and Linux with live Markdown and Typst preview. It is a single-author Tauri 2 application with a vanilla TypeScript frontend and Rust backend.

## Key Facts
- **Frontend:** Vite 6, vanilla TypeScript, CodeMirror 6, Vitest.
- **Backend:** Rust 2021 in `src-tauri/`; Tauri commands are registered in `main.rs`.
- **Encoding:** editor buffers are always LF-normalized; EOL conversion happens only during save.
- **Labels:** encoding labels cross the Rust/TypeScript boundary verbatim.
- **Editor:** line numbers for every file type; Typst and Markdown syntax highlighting via `src/highlight.ts`.
- **Themes:** the 26 CSS custom properties are applied inline by `src/themes.ts`, plus derived vars computed at apply time (`--flash-bg`, `--overlay-hover`, `--accent-contrast`); derived vars are not theme keys and are not stored in theme files (the 8 `--tok-*` names are a fixed contract with `src/highlight.ts`); the Typst preview paper stays white.
- **Preview:** Markdown/mermaid/plot rendering uses the shared `schets` package (adapters in `src/markdown.ts`, `src/mermaid.ts`, `src/plot.ts`; `marked` + `dompurify` peers); Typst uses embedded compilation and SVG output; CSV renders a table via `src/csv.ts` (frontend parse, no IPC). The Typst preview keeps its own zoom (fit-width default, with the controls in a bar pinned to the top of the preview pane) and scroll position, jumps to the source on click, and to the cursor's rendered position on Ctrl+J.
- **AI assistant:** frontend-only (`src/ai/`, plain `fetch`, no backend commands); tool paths are confined to the workspace root plus the active tab (all open tabs when no root is open); edit tools are gated by the diff-approval dialog; the assistant panel is a resizable bottom drawer under the editor and preview panes; the panel header shows the cumulative token usage.
- **UI:** native DOM and `<dialog>`; do not introduce React or Svelte.
- **Tests:** `npm test` and `cd src-tauri && cargo test`.

## Git & Workflow
- Repo: `https://github.com/RubenVanDerVeen/klad.git`
- **No commit/push without explicit user instruction.**
- **Carve-out:** with an approved spec and plan under `docs/artifacts/features/<feature>/`, plan execution may commit at specified task or phase boundaries.
- Default to a feature branch for non-trivial features and plan execution: `feat/<scope>`, `fix/<scope>`, or `chore/<scope>` (Conventional Branch 1.1.0); each plan runs in its own branch cut from the default branch. Small fixes and docs-only edits may land directly on the default branch.
- Commit messages use Conventional Commits 1.0.0.
- Tracked `commit-msg` hook at `.githooks/commit-msg` enforces Conventional Commits. Activate per clone with `git config core.hooksPath .githooks`. Emergency bypass: `git commit --no-verify`.
- **Bundle related changes into a single commit.** One logical change = one commit; never commit per tweak.
- Changelog uses Keep a Changelog 1.1.0; releases use SemVer 2.0.0.

### Versioning
- **Canonical source:** `src-tauri/tauri.conf.json` -> `version`.
- **Sync targets:** `package.json` -> `version`, `src-tauri/Cargo.toml` -> `[package].version`.
- **Policy:** SemVer 2.0.0; release policy is defined by the project-standardization versioning reference.
- **Trigger:** release cutting is deliberate and updates `[Unreleased]` in `CHANGELOG.md`.
- **Last release:** `v0.19.1` - 2027-01-01.

## Components
| Area | Location | Purpose |
|------|----------|---------|
| Frontend | `src/` | Editor, tabs, menus, preview, dialogs, settings |
| Backend | `src-tauri/src/` | File I/O, encoding, EOL, Typst, Tauri commands |
| Packaging | `src-tauri/` | Tauri configuration, ACL, bundle targets |
| Tests | `src/__tests__/`, Rust inline tests | Frontend and backend verification |
| Workspace | `src/workspace.ts`, `src/recents.ts`, `src/tree.ts` | Folder root state, recent folders, sidebar file tree |
| Welcome page | `src/welcome.ts` | Empty-state welcome screen shown when no tabs are open |
| Highlighting | `src/highlight.ts` | Syntax highlight styles for Typst and Markdown |
| Wrap indent | `src/wrapindent.ts` | Hanging indent decorations for soft-wrapped lines |
| Text positions | `src/textpos.ts` | UTF-16 (CodeMirror) to UTF-8 byte offset conversion |
| Note syntax | `src/markdown.ts`, `src/mermaid.ts`, `src/plot.ts` | Thin adapters over the `schets` package (markdown render, mermaid, 2D/3D plots) |
| Package manager | `src/packages.ts`, `src-tauri/src/pkg_cmds.rs` | Typst local package list/add/pull/remove |
| Themes | `src/themes.ts`, `src/themeDialog.ts`, `src-tauri/src/fs_cmds.rs` | Theme definitions, CSS-var application, theme dialogs, theme file commands |
| Styling | `src/styles.css` | Design tokens, shared button/field/list-row control classes |
| AI assistant | `src/ai/` | Bottom-drawer chat panel (resizable height, under the editor and preview panes), agent loop, LLM provider adapters, file tools (approval-gated, workspace root plus the active file), Typst skill, cumulative token usage readout in the panel header |

## Architecture
Layers and the only allowed direction of calls:

| Layer | Location | May call |
|-------|----------|----------|
| UI modules | `src/` | `src/fileio.ts` (IPC wrappers) |
| IPC wrappers | `src/fileio.ts` | Tauri commands registered in `src-tauri/src/main.rs` |
| Backend | `src-tauri/src/` | nothing frontend-side |

- UI modules in `src/` call the IPC wrappers in `src/fileio.ts`, which invoke the Tauri commands registered in `src-tauri/src/main.rs`.
- The frontend never calls the backend directly; the Rust backend never touches the DOM.

## On-demand Context
| File | Purpose |
|------|---------|
| `.agents/todolist.md` | Pending improvements |
| `docs/artifacts/features/` | Specs, plans, reports (one folder per feature) |
| `docs/artifacts/reviews/` | Reviews and audits (flat log) |

## Artifacts
`docs/artifacts/features/<feature>/` is canonical for specs/plans/reports (one folder per feature; suffix signals type: `-design`, `-plan`, `-outline`, `-manifest`, `-report`, `-review`, `-audit`). Reviews and audits live in the flat `docs/artifacts/reviews/` log; do not bury them inside a feature folder. Decision records live in `docs/artifacts/choices/` (`YYYY-MM-DD-<slug>-decision.md`, one row per entry in `index.md`). Use `YYYY-MM-DD-<topic>-<type>.md`. Do not create `docs/superpowers/`, `.planning/`, or extra siblings under `docs/artifacts/`. If one lands anyway, `git rm` it.

## Knowledge graph (graphify)
`graphify-out/` holds a queryable AST-only code graph. If `graphify-out/graph.json` exists, query it before grep/glob/Read for architecture or cross-file questions with `graphify query`. Refresh with `graphify update .` when stale.

## Adding features, modules, or components
Update every applicable catalog in the same change:
- `src-tauri/src/main.rs`: Tauri command registration.
- `src/fileio.ts`: frontend IPC wrappers.
- `src-tauri/tauri.conf.json`: file associations and bundle configuration.
- `src-tauri/capabilities/default.json`: new permissions.
- `package.json` and `src-tauri/Cargo.toml`: dependency catalogs.
- `index.html`: dialog markup referenced by frontend code.
- `src/styles.css`: new dialog buttons and fields consume the shared control classes (`.btn`, `.btn.primary`, `.btn.danger`, `.btn.small`) instead of one-off per-surface button CSS.
- `README.md`, `CHANGELOG.md`, and this component table when user-visible behavior changes.

Stop if a new item is missing from a catalog or catalogs disagree.
