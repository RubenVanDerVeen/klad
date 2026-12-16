# Theme file backend: custom themes_dir and delete_file commands, no fs plugin

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-design.md (Storage & backend), 2026-12-16-color-themes-plan.md Task 1, 2026-12-16-color-themes-report.md; carries 2026-09-30-workspace-arch-custom-commands-decision.md

## Choice

Two new Rust commands in `src-tauri/src/fs_cmds.rs`, house style (custom
`std::fs`, no `tauri-plugin-fs`):

- `themes_dir(app)`: resolves `app_data_dir()`, joins `themes`, runs
  `create_dir_all`, returns the path. The testable helpers
  `themes_dir_at(root)` and `ensure_themes_dir(root)` take an injected root
  (the pkg_cmds pattern).
- `delete_file(path)`: removes a file, returning `Err` with the OS message
  on failure. It is unrestricted like `save_file`: the frontend hands it
  absolute paths, the same local single-user trust model. The tradeoff is
  documented in a `ponytail` comment at the command.

Listing, reading, and writing theme files reuse the existing `list_dir`,
`read_file`, and `save_file` commands. The frontend wrappers are
`themesDir(): Promise<string>` and `deleteFile(path): Promise<void>` in
`src/fileio.ts`. Capabilities needed no change: custom app commands are not
plugin permissions.

## Alternatives rejected

- `tauri-plugin-fs` for the directory scan and delete: rejected (carried
  2026-09-30 decision); the custom commands keep the permission surface
  unchanged.
- Restricting `delete_file` to the themes directory: rejected for now; a
  path-prefix guard would be asymmetric with `save_file`, which is equally
  unrestricted under the same trust model.

## Revisit when

- A second feature needs general file deletion: consider whether
  `delete_file` moves behind a path guard (or `save_file` gets one too,
  symmetrically).
