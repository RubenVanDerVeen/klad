# Typst package manager: git via shell-out

- Date: 2026-12-14
- Status: active
- Context: Klad needs to clone and `git pull` Typst local packages; no git
  integration existed and the repo instinct is "no new dependencies"
  (2026-09-30 workspace-arch decision). The embedded compiler already resolves
  local packages via `typst-kit`'s `FsPackages::system_data()`.
- Decision: shell out to the `git` binary via `std::process::Command`
  (CREATE_NO_WINDOW on Windows); packages live in the `FsPackages::system_data()`
  directory so listing and compilation share one source of truth; install
  paths derive from the repo's `typst.toml` (`[package]` name/version,
  hand-parsed, no `toml` dependency added).
- Alternatives rejected: `git2`/libgit2 (heavyweight new dependency, SSH and
  credential-helper setup worse than real git); `tauri-plugin-shell` (new
  plugin + capability changes, JS-side orchestration).
- Consequences: requires git on PATH (surfaced as a clear error in the dialog
  status line); the user's own git credentials make private repos work with
  zero configuration; typst re-parses and validates each manifest on import,
  so the hand parser only steers the install path.
