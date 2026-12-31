# AI tool paths: confined to the workspace root or open tabs

- Date: 2026-12-18
- Status: superseded (with a root open, the reachable set widened to the root plus the active tab's file, per `2026-12-31-ai-tool-path-active-file-decision.md`; the rootless clause carries over unchanged)
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

`resolveToolPath` in `src/ai/tools.ts` (frontend policy layer) confines every tool path: with a workspace root open, paths resolve against it and anything that escapes the root (`..`, absolute paths elsewhere) is rejected; without a root, only paths matching an open tab resolve. The backend commands (`read_file`, `save_file`, `list_dir`) stay unrestricted by design, per the carried 2026-09-30-workspace-arch-custom-commands decision; the AI's reach is defined only in the frontend tools layer.

## Alternatives rejected

- Backend-side confinement: contradicts the workspace-arch trust model (local single user, unrestricted custom commands); adding AI-specific restrictions to the backend would fork that policy.
- No confinement (trust the model): a prompt-injected instruction could steer the agent at any path the unrestricted backend can reach.

## Revisit when

Tools gain capabilities beyond the workspace (network fetch, shell commands); every new tool must state its own confinement rule in `src/ai/tools.ts` or this record is superseded.
