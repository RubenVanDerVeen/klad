# Typst local package manager: design

- Date: 2026-12-14
- Status: direction approved by user (design questionnaire, 2026-12-14)
- Feature folder: `docs/artifacts/features/typst-packages/`

## Goal

Manage the Typst packages installed in the Typst local package data dir from inside Klad:

- **List** installed packages (namespace / name / version / git origin / description).
- **Add** a new local package by pasting a git URL: Klad clones the repo, reads `typst.toml`, installs into the data dir, and the package becomes importable as `@<namespace>/<name>:<version>`.
- **Pull**: run `git pull` per package or on all packages at once.
- **Remove** an installed package.

The embedded compiler already resolves local packages from the OS data dir via `typst-kit`'s `SystemPackages` (`src-tauri/src/typst_compile.rs:190-216`), and `compile_impl` rebuilds the package store on every compile, so no compiler changes and no cache invalidation are needed. After an add or pull, the next preview compile picks the package up.

## User-visible behavior

- The File menu gains a "Typst packages…" item that opens a native `<dialog>` (same pattern as the font dialog).
- Dialog contents:
  - Status line showing the result of the last operation (git output, or an error message).
  - Add form: git URL input + namespace input (default `local`) + Add button.
  - "Pull all" button.
  - Table of installed packages; per row: namespace, name, version, origin URL (or `-`), a Pull button (disabled when the row has no `.git`), and a Remove button with two-step confirm.
- After a successful add or pull, the Typst preview recompiles immediately.
- Removed or added packages are reflected in the table without reopening the dialog.
- Import usage in documents: `#import "@local/<name>:<version>"`.

## Non-goals

- Multi-package repos (a `typst.toml` must exist at the repository root; collection repos are rejected with a clear error).
- Managing the `preview` namespace / downloader cache (the typst universe downloader already handles it; this feature is purely additive (see the release-profile-slimming decision)).
- Branch switching, package search/discovery, custom install dir, submodules, git authentication UI.

## Constraints carried from decision records

- `2026-09-30-workspace-arch-custom-commands-decision`: plain custom Tauri commands using std; no `tauri-plugin-fs`, no new plugins, no capability/scope changes. → git runs via `std::process::Command` in Rust; no `tauri-plugin-shell`.
- `2026-12-14-typst-cargo-feature-gate-decision`: lite builds keep command names; marker `typst-preview-unavailable` duplicated on both sides. → all five new commands are feature-gated with lite stubs.
- `2026-12-12-typst-wire-page-sizes-decision`: wire DTO fields are snake_case, verbatim.
- `2026-12-14-recent-folders-mru-decision`: whole-menu rebuilds leak resources. → the menu item is added once at setup; no rebuild churn.
- `2026-12-12-typst-preview-pane-dom-decision`: new preview chrome must follow the TS-built, `isConnected`-invalidated pattern. → not applicable here: the dialog lives in `index.html` like the other dialogs, not inside `#preview`.

## Approaches considered

1. **Rust commands shelling out to the `git` binary (chosen).** No new dependencies; uses the user's existing git config, SSH keys, and credential helpers, so private repos work with zero effort; consistent with the repo's "plain custom commands" precedent. Requires git on PATH (surfaced as a clear error when missing).
2. **`git2` crate (bundled libgit2).** Works without git installed, but adds a heavyweight dependency (against the repo's no-new-deps instinct) and makes SSH/credential auth for private repos much harder than real git. Rejected.
3. **Frontend orchestration via `tauri-plugin-shell`.** New plugin + capability changes + JS-side process handling. Rejected.

User confirmed: shell-out git, default data dir, `typst.toml`-derived install path, action set {list, add, pull, pull all, remove}, dialog-from-menu UI.

## Backend: new module `src-tauri/src/pkg_cmds.rs`

Feature-gated like `typst_compile.rs` (`#[cfg(feature = "typst")]` for the real implementation, `#[cfg(not(feature = "typst"))]` stubs with the same command names returning the `typst-preview-unavailable` marker error). `mod pkg_cmds;` in `main.rs` is unconditional; all five commands are registered in the `invoke_handler` list.

All commands are `#[tauri::command(async)]`: git clone/pull is slow and network-bound; the existing comment at `typst_compile.rs:364-366` documents why (blocking the IPC/main thread would freeze the window).

### Data dir

The same directory compilation uses: `typst_kit`'s `FsPackages::system_data()` (which resolves `dirs::data_dir()/typst/packages`) - its `path()` accessor is public in 0.15.1 (verified against the crate source). Listing and compilation share one source of truth; no path replication. It returns `Option`; `None` maps to the error "failed to resolve the Typst packages directory".

### Commands

All string args validated before any path join: namespace, name, and version must be non-empty, single path components (no separators, no `..`, not absolute), namespace additionally matching `[a-z0-9_-]+`. The joined package path must remain under the data dir.

1. `list_packages() -> Result<Vec<PackageInfo>, String>`
   Scans `<data>/<namespace>/<name>/<version>`: a directory counts as a package only if it contains `typst.toml`; everything else is skipped. `PackageInfo { namespace: String, name: String, version: String, origin: Option<String>, description: Option<String> }` (snake_case on the wire). `origin` is parsed from `.git/config` (the `url =` line under `[remote "origin"]`) - a plain file read, so listing works without git on PATH. `description` comes from the package's `typst.toml`.

2. `add_package(url: String, namespace: String) -> Result<PackageInfo, String>`
   - Clone `url` into a unique temp dir under `std::env::temp_dir()` (`git clone <url> <tmp>`; plain clone, no depth flag).
   - Read `<tmp>/typst.toml`; missing → error "no typst.toml at repository root".
   - Parse `name` and `version` with a small hand parser for the flat string keys of the `[package]` table (`name`, `version`, `description`), validating name against `[a-z0-9_-]+` and version against `^\d+\.\d+\.\d+(-[\w.-]+)?$`. Verified against the crate sources: the `typst` crate exposes no parse-from-string API for `PackageManifest` - deserializing it would need a new direct `toml` dependency (rejected, no-new-deps); and `typst-kit` never reads `typst.toml` (its `obtain()` is a pure directory-existence check) - `typst-eval` re-parses and validates the manifest on import, so the hand parser only steers the install path. Missing name or version → error.
   - Destination `<data>/<namespace>/<name>/<version>`; if it exists → error "already installed @<ns>/<name>:<version>, remove it first".
   - Move: `fs::rename`, falling back to recursive copy + remove on cross-device failure. Clean up the temp dir on any failure.
   - Returns the `PackageInfo` with `origin = Some(url)`.

3. `pull_package(namespace: String, name: String, version: String) -> Result<String, String>`
   Requires `.git` in the package dir (else error "not a git repository"). Runs `git -C <dir> pull` (plain pull, merge commits allowed, matching the "easily git pull" ask). Ok = trimmed combined stdout/stderr; Err = trimmed stderr or spawn error.

4. `pull_all_packages() -> Result<Vec<PullResult>, String>`
   Pulls every listed package that has `.git`, sequentially. `PullResult { namespace: String, name: String, version: String, ok: bool, message: String }`.

5. `remove_package(namespace: String, name: String, version: String) -> Result<(), String>`
   Path-guarded `fs::remove_dir_all` of the package dir (removes the nested `.git` too).

### Process spawning

`std::process::Command::new("git")` with `.output()` (waits, captures stdout/stderr). On Windows set `CREATE_NO_WINDOW` (`std::os::windows::process::CommandExt::creation_flags(0x0800_0000)`) to avoid a console flash. Spawn failure (git not on PATH) → `Err("git not found: <error>")`.

### Testability

The git-touching logic is factored so tests can inject a fake: `add_package` takes an internal clone step (a function producing the cloned dir), and pull takes a command-runner. Real-git tests are allowed but must skip when git is absent from PATH.

## Frontend

### IPC wrappers (`src/fileio.ts`, existing pattern `:56-63`)

```ts
export interface PackageInfo { namespace: string; name: string; version: string; origin: string | null; description: string | null; }
export interface PullResult { namespace: string; name: string; version: string; ok: boolean; message: string; }
listPackages(): Promise<PackageInfo[]>            // invoke("list_packages")
addPackage(url, namespace): Promise<PackageInfo>  // invoke("add_package", { url, namespace })
pullPackage(namespace, name, version): Promise<string>
pullAllPackages(): Promise<PullResult[]>
removePackage(namespace, name, version): Promise<void>
```

Command name strings are the exact Rust fn names (snake_case), matching `compile_typst`.

### Dialog (`index.html` + new `src/packages.ts`)

- `<dialog id="packageDialog">` in `index.html`: heading, status line (`#pkgStatus`), Add form (`#pkgUrl` text input, `#pkgNamespace` text input defaulting to `local`, submit button), `#pkgPullAll` button, a table container (`#pkgTable`), and a Close button. Styling follows the existing dialog styles.
- `src/packages.ts` is the dialog controller, module-scoped like `src/tree.ts`: builds rows imperatively from `listPackages()`, wires buttons.
  - Pull button disabled when `origin` is null (not a git repo).
  - Remove = two-step confirm on the row's button (first click arms it into "Confirm remove?" for ~3 s; second click calls `removePackage`). No extra dialog.
  - Status line renders the last result: pull output, pull-all summary (`n pulled, m failed: …`), add errors, remove confirmations.
  - Namespace input validated client-side against `[a-z0-9_-]+` before invoking Add.
  - After a successful add, pull, or pull-all: reload the table and trigger a Typst preview refresh.
  - Lite builds: `listPackages` failing with the `typst-preview-unavailable` marker shows "Typst preview unavailable in this build" in the status line (mirrors existing marker handling).
- Exported entry: `openPackagesDialog()` (or a small setup + open pair) called from the menu action.

### Preview refresh

After add/pull, call the existing preview refresh path so the new package compiles immediately. If `src/preview.ts` does not already export a suitable refresh entry, add one tiny exported function (e.g. `refreshTypstPreview()`) that re-runs the current debounced Typst render; no new state.

### Menu (`src/menu.ts`)

One new File-menu item, "Typst packages…", whose action opens the dialog. Added once at menu setup, no rebuild churn (MRU decision). No accelerator required.

## Error handling

Every routine failure (git stderr, missing git, existing version conflict, missing `typst.toml`, non-git pull) surfaces as text in the dialog's status line. `showError` is not used for these; the status line is the error surface for this feature.

## Testing

Backend: inline `#[cfg(test)]` in `pkg_cmds.rs`, temp data dirs mirroring the `test_packages()` fixture pattern in `typst_compile.rs:642-662`:

- `list`: fixture `ns/name/version` trees; skips dirs without `typst.toml`; parses origin from a fixture `.git/config`.
- manifest parsing: name/version/description extracted; missing name or version → error; invalid charset/version → error.
- path guards: `..`, absolute paths, and separators rejected in namespace/name/version.
- `add` with an injected clone step (fixture dir copy instead of git): success installs to the right path and returns info; existing destination → conflict error; missing `typst.toml` → error.
- `pull` with an injected runner: output passthrough; non-git dir → error.
- `remove`: temp dir removed; guarded path rejected.
- Optional: one real-`git` add/pull round trip, skipped when git is not on PATH.

Frontend: `src/__tests__/packages.test.ts` (vitest, fileio wrappers mocked like `compileTypst` in the existing Typst preview tests):

- renders rows from `listPackages`; Pull disabled when `origin` is null.
- add success appends a row and refreshes; add failure shows the message in the status line.
- invalid namespace rejected before invoking.
- pull / pull-all update the status line (summary for all).
- remove two-step: one click does not invoke the wrapper; the armed second click does.
- unavailable-marker error shows the "unavailable" status.

## Catalog updates (same change)

- `src-tauri/src/main.rs`: register the five commands. ✓ (Task 1)
- `src/fileio.ts`: IPC wrappers. ✓ (Task 2)
- `index.html`: dialog markup. ✓ (Task 3)
- `README.md`: short feature section with the `@local/name:version` import example.
- `CHANGELOG.md`: `[Unreleased] → Added` entry.
- `AGENTS.md`: component-table row for the package manager (`src/packages.ts`, `src-tauri/src/pkg_cmds.rs`).
- `package.json` / `src-tauri/Cargo.toml`: **unchanged** (no new dependencies).
- `src-tauri/tauri.conf.json` / `capabilities/default.json`: **unchanged** (no new permissions).
- `docs/artifacts/choices/2026-12-14-typst-package-manager-git-shell-decision.md` + `index.md` row: git via shell-out (not git2), default typst data dir, `typst.toml`-derived install path.

## Versioning

Canonical source `src-tauri/tauri.conf.json` → expected bump for this feature: **minor** (0.12.0 → 0.13.0). Per AGENTS.md, release cutting is deliberate and updates `[Unreleased]`; the bump lands at the release cut, not during plan execution.

## Verification

- `cd src-tauri && cargo test`
- `npm test`
