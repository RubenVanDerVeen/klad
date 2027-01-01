# AI tool paths: workspace root plus the active tab's file; all open tabs when rootless

- Date: 2026-12-31
- Status: active (resolution-form clause superseded in part: the resolver now returns OS-native path strings while comparison stays in the `normalizePath` space, per `2026-12-31-ai-tool-path-os-native-resolution-decision.md`; the reachable set, the rootless exact-or-suffix clause, and the frontend-only enforcement point are all unchanged)
- Source: docs/artifacts/features/ai-context-and-panel/2026-12-31-ai-context-and-panel-design.md (supersedes 2026-12-18-ai-tool-path-confinement-decision.md)

## Choice

`resolveToolPath` in `src/ai/tools.ts` (frontend policy layer) still confines every tool path, but the rooted reachable set widens from root-only to root plus the active tab's file: with a workspace root open, a path resolves iff it is under the root (`sameOrUnder`) or it equals the active tab's path after the same `normalizePath` used elsewhere. Only that one file is exempt: other open tabs outside the root, `..` escapes that do not land on the active file, and unrelated absolute paths stay rejected. Without a root, the exact-or-suffix match against open tab paths is unchanged.

`ToolContext` carries `activePath` (snapshotted once per send in `src/ai/panel.ts`, wired from `src/main.ts` as `activeTab()?.meta.path ?? null`), so the agent is location-aware without any cursor or selection context. `list_files` with a root appends `open (outside the project): <abs>` when the active file is outside the root, so the model can discover it; the rootless listing is unchanged. Rejection messages are branch-specific via `outsideMsg`: rooted means "outside the project and is not the active file", rootless means "no open file matches". `buildSystemPrompt(typstActive, active)` names the active file and whether it is inside or outside the project (omitted when no file is open). The backend commands stay unrestricted by design, per the carried 2026-09-30-workspace-arch-custom-commands decision; the AI's reach is still defined only in the frontend tools layer.

Supersedes 2026-12-18-ai-tool-path-confinement-decision.md: that record permitted no open-tab access while a root is open, which made the file the user is actively editing unreachable whenever it lives outside the project folder (the bug this decision fixes). The rootless clause and the frontend-only enforcement point carry over unchanged.

## Alternatives rejected

- Project plus all open tabs while a root is open: looser than needed; the user picked the active file only, so a background tab outside the project stays agent-unreachable.
- Keep root-only (no change): leaves the exact user-visible bug; the file being edited is invisible to `read_file`/`edit_file`/`write_file` and `list_files`.
- Active file plus cursor line or selection context: out of scope (YAGNI); the path alone is enough for the file tools.
- Backend-side confinement: stays rejected per the carried workspace-arch trust model (local single user, unrestricted custom commands).

## Revisit when

Tools gain capabilities beyond files (network fetch, shell commands), the rooted reachable set widens again (for example all open tabs while a root is open), or a new tool needs a different reachable set; then state its own confinement rule in `src/ai/tools.ts` or supersede this record.
