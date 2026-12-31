# AI tool path resolution: slash-folded comparison, OS-native return values

- Date: 2026-12-31
- Status: active
- Source: docs/artifacts/features/ai-file-tools-unc-root/2026-12-31-ai-file-tools-unc-root-design.md (Resolver contract, Approaches), 2026-12-31-ai-file-tools-unc-root-report.md; supersedes in part 2026-12-31-ai-tool-path-active-file-decision.md

## Choice

`resolveToolPath` in `src/ai/tools.ts` keeps the slash-folded `normalizePath` space as the only comparison space (containment, active-tab equality, rootless matching, suffix derivation), but what it returns is an OS-native path string: the verbatim root plus a separator-joined suffix (backslash when the raw root is Windows-style: `\\server\share`, `//server/share`, or a drive letter; slash for POSIX roots), with input casing preserved in the suffix. Comparison is case-insensitive iff the raw root is Windows-style (UNC in either slash style or a drive letter). Leading-backslash input is absolute-shaped, so a single-backslash UNC form is never spliced onto the root a second time; root-relative input carries no leading separator. The active tab's stored path is returned verbatim (it is a real OS path by construction). The reachable set itself is unchanged: under the root plus the active tab's file when a root is open, the rootless exact-or-suffix matching unchanged; `list_files` already passes native paths and stays untouched.

Supersedes in part 2026-12-31-ai-tool-path-active-file-decision.md: that record pinned "the same `normalizePath` used elsewhere" as the form used for resolution. `normalizePath` is now comparison-only, and the resolver emits OS-native strings that the backend's raw `std::fs` can open on the host platform (previously `\\server\share\x` became `/server/share/x` and `C:\x` became `/C:/x`, which Windows cannot open). Every other clause of that record carries over unchanged: the reachable set, the active-file exemption, the rootless clause, and the frontend-only enforcement point.

## Alternatives rejected

- Root-aware path resolution in the Rust commands (spec approach B): contradicts the workspace-arch trust model (the AI's reach is defined only in the frontend tools layer), forks confinement across the FFI boundary, and has a bigger blast radius (commands, capabilities review, Rust tests).
- Canonicalize or normalize roots at storage time (spec approach C): contradicts the verbatim-roots MRU decision (2026-12-14-recent-folders-mru-decision.md), ripples through tree, recents, and session restore, and would still not fix drive-letter or absolute input mangling.
- A new shared `src/paths.ts` module for the policy: stays rejected per 2026-12-16-shared-basename-helper-decision.md; the path-policy family's home is `src/ai/tools.ts`.

## Revisit when

Roots stop being stored verbatim (the MRU decision is superseded), a root form appears that is neither Windows-style nor POSIX, or tool path handling moves behind a real path library; then state the new resolution rule in `src/ai/tools.ts` or supersede this record.
