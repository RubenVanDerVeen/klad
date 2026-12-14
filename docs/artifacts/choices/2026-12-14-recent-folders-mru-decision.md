# Recent Folders: separate MRU storage key, live submenu rebuild, lazy prune-on-click

- Date: 2026-12-14
- Status: active
- Source: docs/artifacts/features/recent-folders/2026-12-14-recent-folders-design.md (Goal, Non-goals, Components, Approaches considered, Error handling), 2026-12-14-recent-folders-plan.md, 2026-12-14-recent-folders-report.md

## Choice

The File menu's Recent Folders feature keeps its MRU list in a dedicated `klad-recent-folders` localStorage key with the wrapped shape `{ "folders": string[] }` (shape-checked parse, cap-on-parse, best-effort persist, never throws - the per-module storage discipline of `workspace.ts`/`settings.ts`), deliberately not extending `klad-workspace`: `klad-workspace` stays canonical for startup restore, boot restore does not record, and closing a folder does not remove it from recents. MRU semantics: cap 10 (`RECENT_FOLDERS_LIMIT`), exact-match dedupe with move-to-front, and verbatim absolute paths as returned by the open-folder dialog (no canonicalization). The submenu is mutated in place: `syncRecentFolders` rebuilds the Recent Folders submenu's items via `Submenu.items()`/`remove()`/`append()`, because `@tauri-apps/api` 2.11.1 bakes menu actions at item construction (no `setAction`) and offers no hide/show and no removeAll; the app menu itself is still built and `setAsAppMenu`-ed exactly once, so no `Menu` resource is abandoned and no `CheckMenuItem` state needs re-syncing. Entries are validated lazily and pruned only when explicitly picked (a missing folder triggers `removeRecentFolder` plus a transient 4 s `flashStatus` note in `#sb-msg`); there is no fs watcher, no startup sweep, and no manual list-management UI. The existence probe reuses the existing `list_dir` IPC through `listDir` - no new Tauri command, no tauri-plugin-fs, no capability change. Delivery semantics: the version fields were bumped to 0.12.0 (minor, new user-visible feature) in the plan's final task as `chore(version): bump to 0.12.0`, while the CHANGELOG entry stays under `[Unreleased]`; the dated heading, link ref, `chore(release)` commit, and tag belong to the user-invoked release cut (AGENTS.md Versioning). Carried constraints honored: `2026-09-30-workspace-tree-scope-decision.md` (lazy, validate-on-demand) and `2026-09-30-workspace-arch-custom-commands-decision.md` (custom commands, no fs plugin).

## Alternatives rejected

- Extending `klad-workspace` to `{root, recents}`: couples history to the boot-critical restore key and forces migration-tolerant parsing there; a separate key has zero migration risk and mirrors the settings/workspace/session per-module precedent.
- Whole-menu rebuild on change (`Menu.new` + `setAsAppMenu` again): leaks a `Menu` resource per rebuild and requires re-syncing the sidebar/preview/wrap `CheckMenuItem` states, touching every menu concern for a File-menu-only feature.
- Fixed 10 placeholder items updated via `setText`/`setEnabled`: Tauri has no hide/show, so unused slots would appear as greyed-out entries.
- Eager validation of entries (fs watcher or startup sweep): rejected for lazy click-time validation, per the 2026-09-30 workspace-tree-scope choice.
- A modal dialog for a missing folder: rejected in favor of the transient 4 s status-bar note.
- A manual list-management / "clear list" UI: pruning on click is the only removal path.
- A new existence-probe Tauri command or tauri-plugin-fs: `list_dir` already answers the question; no new IPC surface, per the 2026-09-30 workspace-arch-custom-commands choice.
- Recent files, path canonicalization, i18n: explicit non-goals (recent files was already cut in klad SP1; labels stay hardcoded English like the rest of `src/menu.ts`).
- Renaming `[Unreleased]` to a dated `0.12.0` heading or rewording the version commit as `chore(release)` on the feature branch: rejected; release cutting is deliberate and user-invoked per AGENTS.md.

## Revisit when

- Tauri's menu JS API gains `setAction` on items or `removeAll`/hide-show on submenus: the per-sync wholesale rebuild could become in-place mutation.
- The persistence layer moves off per-module localStorage keys, or `klad-workspace` is redesigned: revisit the separate-key split then.
- Recent files, path canonicalization, or a list-management UI becomes wanted: all explicit non-goals of this choice.
- Exact-match dedupe starts misbehaving on case-insensitive or symlinked filesystems: normalization may become necessary - deliberately not added now.
