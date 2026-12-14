# Typst local package manager: implementation plan

- Date: 2026-12-14
- Spec: `docs/artifacts/features/typst-packages/2026-12-14-typst-package-manager-design.md`
- Branch: `feat/typst-packages`, cut from the default branch. Commit the spec and plan first: `docs(typst): add Typst package manager design and plan`.
- Conventions: Conventional Commits 1.0.0; one commit per task; after branching run `git config core.hooksPath .githooks` (the tracked hook enforces the commit format).
- Verification: `cd src-tauri && cargo test` (Rust) and `npm test` + `npm run build` (frontend, from repo root).
- Versioning: no version bump during execution. Canonical source is `src-tauri/tauri.conf.json`; the expected bump for this feature is minor (0.12.0 → 0.13.0), applied at the deliberate release cut per AGENTS.md, not by these tasks.
- Parallel waves: Tasks 1+2 (disjoint files) → Task 3 → Task 4.

---

### Task 1: Backend package commands (`pkg_cmds.rs`)

**Files:**
- Create: `src-tauri/src/pkg_cmds.rs`
- Modify: `src-tauri/src/main.rs` (mod declaration + invoke_handler registration)

**Depends:** none

**Interfaces:**
- Consumes: nothing from earlier tasks. `typst_kit`'s `FsPackages` (already a dependency behind the default-on `typst` cargo feature; crate source `typst-kit-0.15.1/src/packages.rs`, if the import path below differs, match the module that `src-tauri/src/typst_compile.rs` already imports `SystemPackages` from).
- Produces (wire contract, snake_case verbatim): Tauri commands `list_packages()`, `add_package(url, namespace)`, `pull_package(namespace, name, version)`, `pull_all_packages()`, `remove_package(namespace, name, version)`; DTOs `PackageInfo { namespace, name, version, origin, description }` and `PullResult { namespace, name, version, ok, message }`.

- [ ] **Step 1: Write the failing tests and register the module**

Create `src-tauri/src/pkg_cmds.rs` with the DTOs and the test module below (the implementation fns don't exist yet, so `cargo test` must fail to compile), and add `mod pkg_cmds;` to `src-tauri/src/main.rs` right after `mod fs_cmds;` so the module is compiled:

```rust
//! Typst local package management: list, add (git clone), pull, remove.
//!
//! Packages live in the Typst data dir that `typst-kit`'s `FsPackages`
//! resolves for compilation, so anything installed here is picked up by the
//! next preview compile without any invalidation.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// A package installed under the Typst data dir. Wire fields are snake_case
/// and cross the boundary verbatim.
#[derive(Debug, Clone, Serialize)]
pub struct PackageInfo {
    pub namespace: String,
    pub name: String,
    pub version: String,
    pub origin: Option<String>,
    pub description: Option<String>,
}

/// Result of one `git pull` in `pull_all_packages`.
#[derive(Debug, Clone, Serialize)]
pub struct PullResult {
    pub namespace: String,
    pub name: String,
    pub version: String,
    pub ok: bool,
    pub message: String,
}

#[cfg(all(test, feature = "typst"))]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "klad-pkg-test-{tag}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_pkg(
        root: &Path,
        ns: &str,
        name: &str,
        version: &str,
        manifest: &str,
        origin: Option<&str>,
    ) -> PathBuf {
        let dir = root.join(ns).join(name).join(version);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("typst.toml"), manifest).unwrap();
        if let Some(url) = origin {
            fs::create_dir_all(dir.join(".git")).unwrap();
            fs::write(
                dir.join(".git").join("config"),
                format!("[core]\n[remote \"origin\"]\n\turl = {url}\n"),
            )
            .unwrap();
        }
        dir
    }

    const HELLO_MANIFEST: &str = r#"
[package]
name = "hello"
version = "0.1.0"
entrypoint = "lib.typ"
description = "Says hello"
"#;

    #[test]
    fn component_validation_rejects_unsafe_input() {
        assert!(is_valid_component("local"));
        assert!(is_valid_component("my-pkg_2"));
        for bad in ["", "..", "a/b", "A", "a b", "a\\b", "/abs"] {
            assert!(!is_valid_component(bad), "{bad:?} must be rejected");
        }
    }

    #[test]
    fn version_validation() {
        assert!(is_valid_version("0.1.0"));
        assert!(is_valid_version("1.2.3-rc.1"));
        assert!(is_valid_version("1.2.3-rc_1"));
        for bad in ["0.1", "x.y.z", "", "../0.1.0", "0.1.0/"] {
            assert!(!is_valid_version(bad), "{bad:?} must be rejected");
        }
    }

    #[test]
    fn manifest_parsing_extracts_and_validates() {
        let m = parse_manifest(HELLO_MANIFEST).unwrap();
        assert_eq!(m.name, "hello");
        assert_eq!(m.version, "0.1.0");
        assert_eq!(m.description.as_deref(), Some("Says hello"));
        assert!(parse_manifest("[package]\nname = \"x\"\n")
            .unwrap_err()
            .contains("version"));
        assert!(parse_manifest("[package]\nname = \"Bad Name\"\nversion = \"0.1.0\"\n")
            .unwrap_err()
            .contains("invalid"));
        assert!(parse_manifest("[other]\nname = \"hello\"\nversion = \"0.1.0\"\n")
            .unwrap_err()
            .contains("name"));
    }

    #[test]
    fn list_reports_packages_and_skips_others() {
        let root = temp_root("list");
        write_pkg(
            &root,
            "local",
            "hello",
            "0.1.0",
            HELLO_MANIFEST,
            Some("https://example.com/hello.git"),
        );
        write_pkg(
            &root,
            "preview",
            "cetz",
            "0.3.0",
            "[package]\nname = \"cetz\"\nversion = \"0.3.0\"\n",
            None,
        );
        // Junk: a dir without typst.toml (even with .git) and a stray file.
        fs::create_dir_all(root.join("local").join("junk").join("0.1.0").join(".git")).unwrap();
        fs::write(root.join("notes.txt"), "x").unwrap();

        let packages = list_packages_impl(&root).unwrap();
        let ids: Vec<String> = packages
            .iter()
            .map(|p| format!("@{}/{}:{}", p.namespace, p.name, p.version))
            .collect();
        assert_eq!(ids, vec!["@local/hello:0.1.0", "@preview/cetz:0.3.0"]);
        assert_eq!(
            packages[0].origin.as_deref(),
            Some("https://example.com/hello.git")
        );
        assert_eq!(
            packages[0].description.as_deref(),
            Some("Says hello")
        );
        assert_eq!(packages[1].origin, None);
    }

    #[test]
    fn list_on_missing_dir_reports_no_packages() {
        let root = temp_root("missing");
        let missing = root.join("does-not-exist");
        assert!(list_packages_impl(&missing).unwrap().is_empty());
    }

    #[test]
    fn add_installs_clone_into_data_dir() {
        let repo = temp_root("repo");
        write_pkg(&repo, "ignored", "ignored", "ignored", HELLO_MANIFEST, None);
        let data = temp_root("data");
        let url = repo.to_string_lossy().to_string();
        let fake_clone = |url: &str, target: &Path| {
            copy_dir_recursive(Path::new(url), target).map_err(|e| e.to_string())
        };

        let info = add_package_impl(&data, &url, "local", &fake_clone).unwrap();
        assert_eq!(info.namespace, "local");
        assert_eq!(info.name, "hello");
        assert_eq!(info.version, "0.1.0");
        assert_eq!(info.origin.as_deref(), Some(url.as_str()));
        assert_eq!(info.description.as_deref(), Some("Says hello"));
        assert!(data.join("local").join("hello").join("0.1.0").join("typst.toml").is_file());
    }

    #[test]
    fn add_conflict_missing_manifest_and_bad_namespace() {
        let data = temp_root("data2");
        let repo = temp_root("repo2");
        write_pkg(&repo, "x", "x", "x", HELLO_MANIFEST, None);
        write_pkg(&data, "local", "hello", "0.1.0", HELLO_MANIFEST, None);
        let url = repo.to_string_lossy().to_string();
        let fake_clone = |url: &str, target: &Path| {
            copy_dir_recursive(Path::new(url), target).map_err(|e| e.to_string())
        };

        let err = add_package_impl(&data, &url, "local", &fake_clone).unwrap_err();
        assert!(err.contains("already installed"), "{err}");

        let bare = temp_root("bare");
        fs::create_dir_all(bare.join("src")).unwrap();
        fs::write(bare.join("src").join("lib.typ"), "").unwrap();
        let url2 = bare.to_string_lossy().to_string();
        let err2 = add_package_impl(&data, &url2, "local", &fake_clone).unwrap_err();
        assert!(err2.contains("typst.toml"), "{err2}");

        let err3 = add_package_impl(&data, &url2, "Local", &fake_clone).unwrap_err();
        assert!(err3.contains("invalid namespace"), "{err3}");
    }

    #[test]
    fn pull_runs_git_in_the_package_dir() {
        let data = temp_root("pull");
        let dir = write_pkg(
            &data,
            "local",
            "hello",
            "0.1.0",
            HELLO_MANIFEST,
            Some("https://example.com/hello.git"),
        );
        let mut seen: Vec<(PathBuf, String)> = Vec::new();
        let runner = |dir: &Path, args: &[&str]| {
            seen.push((dir.to_path_buf(), args.join(" ")));
            Ok("Already up to date.".to_string())
        };

        let out = pull_package_impl(&data, "local", "hello", "0.1.0", &runner).unwrap();
        assert_eq!(out, "Already up to date.");
        assert_eq!(seen, vec![(dir, "pull".to_string())]);

        write_pkg(&data, "local", "plain", "0.2.0", "[package]\nname=\"plain\"\nversion=\"0.2.0\"\n", None);
        let err = pull_package_impl(&data, "local", "plain", "0.2.0", &runner).unwrap_err();
        assert!(err.contains("not a git repository"), "{err}");
    }

    #[test]
    fn pull_all_collects_per_package_results() {
        let data = temp_root("pullall");
        write_pkg(&data, "local", "hello", "0.1.0", HELLO_MANIFEST, Some("u1"));
        write_pkg(&data, "local", "plain", "0.2.0", "[package]\nname=\"plain\"\nversion=\"0.2.0\"\n", None);
        let runner = |_dir: &Path, _args: &[&str]| Ok("Fast-forward".to_string());

        let results = pull_all_impl(&data, &runner).unwrap();
        assert_eq!(results.len(), 1); // non-git packages are skipped
        assert!(results[0].ok);
        assert_eq!(results[0].message, "Fast-forward");
        assert_eq!(results[0].name, "hello");
    }

    #[test]
    fn remove_deletes_and_guards() {
        let data = temp_root("rm");
        write_pkg(&data, "local", "hello", "0.1.0", HELLO_MANIFEST, Some("u"));

        remove_package_impl(&data, "local", "hello", "0.1.0").unwrap();
        assert!(!data.join("local").join("hello").join("0.1.0").exists());

        let err = remove_package_impl(&data, "local", "hello", "0.1.0").unwrap_err();
        assert!(err.contains("not installed"), "{err}");
        let err2 = remove_package_impl(&data, "..", "hello", "0.1.0").unwrap_err();
        assert!(err2.contains("invalid namespace"), "{err2}");
    }

    #[test]
    fn move_dir_falls_back_to_copy_when_rename_fails() {
        let root = temp_root("move");
        let src = root.join("src");
        fs::create_dir_all(src.join("sub")).unwrap();
        fs::write(src.join("sub").join("f.txt"), "x").unwrap();
        let dst = root.join("dst");
        fs::create_dir_all(dst.join("occupied")).unwrap();
        // Rename onto an existing non-empty directory fails, exercising the
        // copy + remove fallback (the real trigger is a cross-device move).
        move_dir(&src, &dst).unwrap();
        assert!(dst.join("sub").join("f.txt").is_file());
        assert!(!src.exists());
    }

    fn git_available() -> bool {
        std::process::Command::new("git")
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
    }

    #[test]
    fn real_git_add_and_pull_round_trip() {
        if !git_available() {
            return; // environment without git: covered by the stubbed tests above
        }
        let src = temp_root("git_src");
        fs::write(src.join("typst.toml"), HELLO_MANIFEST).unwrap();
        fs::write(src.join("lib.typ"), "#let hello() = [Hello]").unwrap();
        run_git_in(&src, &["init"]).unwrap();
        run_git_in(&src, &["add", "."]).unwrap();
        run_git_in(&src, &["-c", "user.name=test", "-c", "user.email=test@test", "commit", "-m", "init"]).unwrap();

        let data = temp_root("git_data");
        let url = src.to_string_lossy().to_string();
        let info = add_package_impl(&data, &url, "local", &git_clone).unwrap();
        assert_eq!(info.name, "hello");

        let installed = data.join("local").join("hello").join("0.1.0");
        assert!(installed.join("lib.typ").is_file());
        assert_eq!(git_origin(&installed).as_deref(), Some(url.as_str()));

        pull_package_impl(&data, "local", "hello", "0.1.0", &run_git_in).unwrap();
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd src-tauri && cargo test pkg_cmds`
Expected: compile errors - `is_valid_component`, `parse_manifest`, `list_packages_impl`, etc. not defined.

- [ ] **Step 3: Implement the module**

Append to `src-tauri/src/pkg_cmds.rs` (above the tests module, keep the tests module last). Everything implementation-side is gated on the `typst` cargo feature, mirroring `typst_compile.rs`:

```rust
// --- validation ---------------------------------------------------------------

/// Package namespaces and names: lowercase ascii letters, digits, `-`, `_`.
/// This also blocks `..`, separators, and absolute paths.
#[cfg(feature = "typst")]
fn is_valid_component(s: &str) -> bool {
    !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

/// `major.minor.patch` with an optional pre-release suffix.
#[cfg(feature = "typst")]
fn is_valid_version(s: &str) -> bool {
    let (core, pre) = match s.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (s, None),
    };
    let digits = |p: &str| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit());
    let parts: Vec<&str> = core.split('.').collect();
    let core_ok = parts.len() == 3 && parts.iter().all(|p| digits(p));
    let pre_ok = pre.map_or(true, |p| {
        !p.is_empty()
            && p.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
    });
    core_ok && pre_ok
}

#[cfg(feature = "typst")]
fn validate_component(kind: &str, s: &str) -> Result<(), String> {
    if is_valid_component(s) {
        Ok(())
    } else {
        Err(format!(
            "invalid {kind}: {s:?} (allowed: lowercase letters, digits, -, _)"
        ))
    }
}

#[cfg(feature = "typst")]
fn validate_version(s: &str) -> Result<(), String> {
    if is_valid_version(s) {
        Ok(())
    } else {
        Err(format!("invalid version: {s:?} (expected major.minor.patch)"))
    }
}

// --- typst.toml -----------------------------------------------------------------

#[cfg(feature = "typst")]
struct Manifest {
    name: String,
    version: String,
    description: Option<String>,
}

/// Parse the flat string keys we need from a package's `typst.toml`.
/// `typst` itself re-parses and validates the manifest on import; this only
/// steers the install path, so a hand parser beats a new `toml` dependency.
#[cfg(feature = "typst")]
fn parse_manifest(text: &str) -> Result<Manifest, String> {
    let mut section = String::new();
    let mut name: Option<String> = None;
    let mut version: Option<String> = None;
    let mut description: Option<String> = None;
    for line in text.lines() {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        if t.starts_with('[') && t.ends_with(']') {
            section = t[1..t.len() - 1].to_string();
            continue;
        }
        if section != "package" {
            continue;
        }
        if let Some((key, value)) = t.split_once('=') {
            let value = value.trim();
            let value = value
                .strip_prefix('"')
                .and_then(|v| v.strip_suffix('"'))
                .unwrap_or(value);
            match key.trim() {
                "name" => name = Some(value.to_string()),
                "version" => version = Some(value.to_string()),
                "description" => description = Some(value.to_string()),
                _ => {}
            }
        }
    }
    let name = name.ok_or("typst.toml: missing [package] name")?;
    let version = version.ok_or("typst.toml: missing [package] version")?;
    validate_component("package name", &name)?;
    validate_version(&version)?;
    Ok(Manifest { name, version, description })
}

// --- git helpers ----------------------------------------------------------------

/// Build a `git` command, optionally rooted in `dir`. CREATE_NO_WINDOW on
/// Windows so no console flashes.
#[cfg(feature = "typst")]
fn git_command(dir: Option<&Path>, args: &[&str]) -> std::process::Command {
    let mut cmd = std::process::Command::new("git");
    if let Some(dir) = dir {
        cmd.current_dir(dir);
    }
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Run git in `dir`; Ok = trimmed combined output on success, Err = output on failure.
#[cfg(feature = "typst")]
fn run_git_in(dir: &Path, args: &[&str]) -> Result<String, String> {
    let output = git_command(Some(dir), args)
        .output()
        .map_err(|e| format!("git not found: {e}"))?;
    let combined = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
    .trim()
    .to_string();
    if output.status.success() {
        Ok(combined)
    } else {
        Err(combined)
    }
}

/// Read the origin URL from `<dir>/.git/config` without spawning git,
/// so listing works even when git is missing from PATH.
#[cfg(feature = "typst")]
fn git_origin(dir: &Path) -> Option<String> {
    let config = fs::read_to_string(dir.join(".git").join("config")).ok()?;
    let mut in_origin = false;
    for line in config.lines() {
        let t = line.trim();
        if t.starts_with('[') {
            in_origin = t == "[remote \"origin\"]";
        } else if in_origin {
            if let Some((key, value)) = t.split_once('=') {
                if key.trim() == "url" {
                    return Some(value.trim().trim_matches('"').to_string());
                }
            }
        }
    }
    None
}

/// Clone `url` into `target` (what `add_package` needs from git).
#[cfg(feature = "typst")]
fn git_clone(url: &str, target: &Path) -> Result<(), String> {
    let target_str = target.to_string_lossy();
    let output = git_command(None, &["clone", url, &target_str])
        .output()
        .map_err(|e| format!("git not found: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            "git clone failed".to_string()
        } else {
            stderr
        })
    }
}

// --- dir move -------------------------------------------------------------------

#[cfg(feature = "typst")]
fn move_dir(src: &Path, dst: &Path) -> Result<(), String> {
    if let Err(rename_err) = fs::rename(src, dst) {
        // Cross-device fallback: copy, then remove the source.
        copy_dir_recursive(src, dst)
            .map_err(|copy_err| format!("move failed: {rename_err}; copy fallback: {copy_err}"))?;
        fs::remove_dir_all(src)
            .map_err(|rm_err| format!("cleanup after copy failed: {rm_err}"))?;
    }
    Ok(())
}

#[cfg(feature = "typst")]
fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &dst.join(entry.file_name()))?;
        } else {
            fs::copy(entry.path(), dst.join(entry.file_name()))?;
        }
    }
    Ok(())
}

// --- core logic (all take the data dir so tests can inject a temp root) ---------

/// The directory `typst-kit` resolves for compilation: one source of truth.
#[cfg(feature = "typst")]
fn packages_data_dir() -> Result<PathBuf, String> {
    typst_kit::packages::FsPackages::system_data()
        .map(|packages| packages.path().to_path_buf())
        .ok_or_else(|| "failed to resolve the Typst packages directory".to_string())
}

#[cfg(feature = "typst")]
fn list_packages_impl(data_dir: &Path) -> Result<Vec<PackageInfo>, String> {
    let mut packages = Vec::new();
    let entries = match fs::read_dir(data_dir) {
        Ok(entries) => entries,
        // The data dir does not exist until the first package is installed.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(packages),
        Err(e) => return Err(format!("cannot read {}: {e}", data_dir.display())),
    };
    for ns_entry in entries.flatten() {
        if !ns_entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let namespace = ns_entry.file_name().to_string_lossy().to_string();
        for name_entry in fs::read_dir(ns_entry.path()).ok().into_iter().flatten() {
            if !name_entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            let name = name_entry.file_name().to_string_lossy().to_string();
            for ver_entry in fs::read_dir(name_entry.path()).ok().into_iter().flatten() {
                if !ver_entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    continue;
                }
                let dir = ver_entry.path();
                if !dir.join("typst.toml").is_file() {
                    continue; // not a package
                }
                let version = ver_entry.file_name().to_string_lossy().to_string();
                let description = fs::read_to_string(dir.join("typst.toml"))
                    .ok()
                    .and_then(|t| parse_manifest(&t).ok())
                    .and_then(|m| m.description);
                packages.push(PackageInfo {
                    namespace: namespace.clone(),
                    name: name.clone(),
                    version,
                    origin: git_origin(&dir),
                    description,
                });
            }
        }
    }
    packages.sort_by(|a, b| {
        (&a.namespace, &a.name, &a.version).cmp(&(&b.namespace, &b.name, &b.version))
    });
    Ok(packages)
}

/// What `add_package` needs from git: clone `url` into `target`.
#[cfg(feature = "typst")]
type CloneFn = dyn Fn(&str, &Path) -> Result<(), String>;

/// What pull needs from git: run a git command in `dir`.
#[cfg(feature = "typst")]
type RunGitFn = dyn Fn(&Path, &[&str]) -> Result<String, String>;

#[cfg(feature = "typst")]
fn add_package_impl(
    data_dir: &Path,
    url: &str,
    namespace: &str,
    clone: &CloneFn,
) -> Result<PackageInfo, String> {
    validate_component("namespace", namespace)?;
    if url.trim().is_empty() {
        return Err("git URL is empty".to_string());
    }
    let tmp = std::env::temp_dir().join(format!(
        "klad-pkg-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0),
    ));
    let cleanup = |tmp: &Path| {
        let _ = fs::remove_dir_all(tmp);
    };

    if let Err(e) = clone(url, &tmp) {
        cleanup(&tmp);
        return Err(e);
    }
    let manifest_path = tmp.join("typst.toml");
    if !manifest_path.is_file() {
        cleanup(&tmp);
        return Err("no typst.toml at repository root".to_string());
    }
    let manifest = match fs::read_to_string(&manifest_path)
        .map_err(|e| e.to_string())
        .and_then(|t| parse_manifest(&t))
    {
        Ok(m) => m,
        Err(e) => {
            cleanup(&tmp);
            return Err(e);
        }
    };
    let dest = data_dir
        .join(namespace)
        .join(&manifest.name)
        .join(&manifest.version);
    if dest.exists() {
        cleanup(&tmp);
        return Err(format!(
            "already installed @{namespace}/{}:{}, remove it first",
            manifest.name, manifest.version
        ));
    }
    if let Some(parent) = dest.parent() {
        if let Err(e) = fs::create_dir_all(parent) {
            cleanup(&tmp);
            return Err(format!("cannot create {}: {e}", parent.display()));
        }
    }
    if let Err(e) = move_dir(&tmp, &dest) {
        cleanup(&tmp);
        return Err(e);
    }
    Ok(PackageInfo {
        namespace: namespace.to_string(),
        name: manifest.name,
        version: manifest.version,
        origin: Some(url.to_string()),
        description: manifest.description,
    })
}

#[cfg(feature = "typst")]
fn pull_package_impl(
    data_dir: &Path,
    namespace: &str,
    name: &str,
    version: &str,
    run: &RunGitFn,
) -> Result<String, String> {
    validate_component("namespace", namespace)?;
    validate_component("package name", name)?;
    validate_version(version)?;
    let dir = data_dir.join(namespace).join(name).join(version);
    if !dir.join(".git").exists() {
        return Err(format!(
            "@{namespace}/{name}:{version} is not a git repository"
        ));
    }
    run(&dir, &["pull"])
}

#[cfg(feature = "typst")]
fn pull_all_impl(data_dir: &Path, run: &RunGitFn) -> Result<Vec<PullResult>, String> {
    let packages = list_packages_impl(data_dir)?;
    let mut results = Vec::new();
    for p in packages {
        let dir = data_dir.join(&p.namespace).join(&p.name).join(&p.version);
        if !dir.join(".git").exists() {
            continue; // not managed by git: nothing to pull
        }
        let (ok, message) = match run(&dir, &["pull"]) {
            Ok(message) => (true, message),
            Err(message) => (false, message),
        };
        results.push(PullResult {
            namespace: p.namespace,
            name: p.name,
            version: p.version,
            ok,
            message,
        });
    }
    Ok(results)
}

#[cfg(feature = "typst")]
fn remove_package_impl(
    data_dir: &Path,
    namespace: &str,
    name: &str,
    version: &str,
) -> Result<(), String> {
    validate_component("namespace", namespace)?;
    validate_component("package name", name)?;
    validate_version(version)?;
    let dir = data_dir.join(namespace).join(name).join(version);
    if !dir.is_dir() {
        return Err(format!("@{namespace}/{name}:{version} is not installed"));
    }
    fs::remove_dir_all(&dir).map_err(|e| format!("cannot remove {}: {e}", dir.display()))
}

// --- Tauri commands ---------------------------------------------------------------

// `async` so git clone/pull (slow, network-bound) runs off the IPC/main
// thread, matching the existing typst commands.
#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
pub fn list_packages() -> Result<Vec<PackageInfo>, String> {
    list_packages_impl(&packages_data_dir()?)
}

#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
pub fn add_package(url: String, namespace: String) -> Result<PackageInfo, String> {
    add_package_impl(&packages_data_dir()?, &url, &namespace, &git_clone)
}

#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
pub fn pull_package(namespace: String, name: String, version: String) -> Result<String, String> {
    pull_package_impl(&packages_data_dir()?, &namespace, &name, &version, &run_git_in)
}

#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
pub fn pull_all_packages() -> Result<Vec<PullResult>, String> {
    pull_all_impl(&packages_data_dir()?, &run_git_in)
}

#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
pub fn remove_package(namespace: String, name: String, version: String) -> Result<(), String> {
    remove_package_impl(&packages_data_dir()?, &namespace, &name, &version)
}

// --- lite-build stubs: same command names, unavailable marker ---------------------

// One marker per side, shared with typst_compile (feature-gate decision).
#[cfg(not(feature = "typst"))]
use crate::typst_compile::TYPST_UNAVAILABLE;

#[cfg(not(feature = "typst"))]
fn unavailable() -> String {
    format!("{TYPST_UNAVAILABLE}: Typst preview is not available in this build")
}

#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; reachable only via invoke_handler
#[allow(unused_variables)]
pub fn list_packages() -> Result<Vec<PackageInfo>, String> {
    Err(unavailable())
}

#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)]
#[allow(unused_variables)]
pub fn add_package(url: String, namespace: String) -> Result<PackageInfo, String> {
    Err(unavailable())
}

#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)]
#[allow(unused_variables)]
pub fn pull_package(namespace: String, name: String, version: String) -> Result<String, String> {
    Err(unavailable())
}

#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)]
#[allow(unused_variables)]
pub fn pull_all_packages() -> Result<Vec<PullResult>, String> {
    Err(unavailable())
}

#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)]
#[allow(unused_variables)]
pub fn remove_package(namespace: String, name: String, version: String) -> Result<(), String> {
    Err(unavailable())
}
```

Note: if `typst_kit::packages::FsPackages` does not resolve, check the `use` line `typst_compile.rs` already has for `SystemPackages` (crate source is `typst-kit-0.15.1/src/packages.rs`) and import `FsPackages` from the same module.

- [ ] **Step 4: Register the commands in `main.rs`**

Append to the `invoke_handler` list in `src-tauri/src/main.rs` after `typst_compile::typst_jump_from_cursor` (the `mod pkg_cmds;` line was already added in Step 1):

```rust
            pkg_cmds::list_packages,
            pkg_cmds::add_package,
            pkg_cmds::pull_package,
            pkg_cmds::pull_all_packages,
            pkg_cmds::remove_package,
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd src-tauri && cargo test pkg_cmds`
Expected: all tests pass, including `real_git_add_and_pull_round_trip` (which runs its logic, not a skip, when git is on PATH).
Then run the full suite: `cd src-tauri && cargo test`
Expected: all existing + new tests pass.
Also verify the lite build compiles: `cd src-tauri && cargo check --no-default-features`
Expected: compiles with the stub commands, no errors.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/pkg_cmds.rs src-tauri/src/main.rs
git commit -m "feat(typst): add local package manager backend commands"
```

---

### Task 2: Frontend IPC wrappers (`fileio.ts`)

**Files:**
- Modify: `src/fileio.ts` (append after the `compileTypst` wrapper, ~line 63)

**Depends:** none

**Interfaces:**
- Consumes: the command names and DTO shapes from the spec (Task 1 produces the Rust side; the wire contract is fixed there: `list_packages`, `add_package{url,namespace}`, `pull_package{namespace,name,version}`, `pull_all_packages`, `remove_package{namespace,name,version}`).
- Produces: `PackageInfo` and `PullResult` types and wrappers `listPackages()`, `addPackage(url, namespace)`, `pullPackage(namespace, name, version)`, `pullAllPackages()`, `removePackage(namespace, name, version)`, used by Task 3.

- [ ] **Step 1: Add the types and wrappers**

Append to `src/fileio.ts`, following the existing `compileTypst` pattern (typed invoke, snake_case command names, single-word args passed verbatim):

```ts
export interface PackageInfo {
  namespace: string;
  name: string;
  version: string;
  origin: string | null;
  description: string | null;
}

export interface PullResult {
  namespace: string;
  name: string;
  version: string;
  ok: boolean;
  message: string;
}

export function listPackages(): Promise<PackageInfo[]> {
  return invoke<PackageInfo[]>("list_packages");
}

export function addPackage(url: string, namespace: string): Promise<PackageInfo> {
  return invoke<PackageInfo>("add_package", { url, namespace });
}

export function pullPackage(
  namespace: string,
  name: string,
  version: string,
): Promise<string> {
  return invoke<string>("pull_package", { namespace, name, version });
}

export function pullAllPackages(): Promise<PullResult[]> {
  return invoke<PullResult[]>("pull_all_packages");
}

export function removePackage(
  namespace: string,
  name: string,
  version: string,
): Promise<void> {
  return invoke<void>("remove_package", { namespace, name, version });
}
```

- [ ] **Step 2: Verify types and tests**

Run: `npm run build` (runs `tsc`)
Expected: no type errors.
Run: `npm test`
Expected: existing suites pass (nothing else changed).

- [ ] **Step 3: Commit**

```bash
git add src/fileio.ts
git commit -m "feat(typst): add package manager IPC wrappers"
```

---

### Task 3: Packages dialog UI + tests

**Files:**
- Modify: `index.html` (dialog markup after `fontDialog`, which closes at line 58)
- Modify: `src/styles.css` (append dialog styles)
- Create: `src/packages.ts`
- Modify: `src/preview.ts` (export the unavailable marker, line ~104)
- Modify: `src/menu.ts` (MenuActions interface + File-menu item)
- Modify: `src/main.ts` (import + menu action wiring)
- Create: `src/__tests__/packages.test.ts`

**Depends:** Task 2

**Interfaces:**
- Consumes: `listPackages`, `addPackage`, `pullPackage`, `pullAllPackages`, `removePackage`, `PackageInfo`, `PullResult` from `src/fileio.ts` (Task 2).
- Produces: `openPackagesDialog(hooks: { onPackagesChanged(): void })` exported from `src/packages.ts`; DOM ids `packageDialog`, `pkgStatus`, `pkgAddForm`, `pkgUrl`, `pkgNamespace`, `pkgPullAll`, `pkgTable`, `pkgClose`; `MenuActions.managePackages(): void` in `src/menu.ts`.

- [ ] **Step 1: Add the dialog markup to `index.html`**

Insert after the closing `</dialog>` of `fontDialog`:

```html
    <dialog id="packageDialog">
      <h3>Typst packages</h3>
      <div id="pkgStatus" class="pkg-status"></div>
      <form id="pkgAddForm" class="pkg-add" autocomplete="off">
        <input id="pkgUrl" type="text" placeholder="Git URL" aria-label="Git URL" />
        <input id="pkgNamespace" type="text" value="local" aria-label="Namespace" />
        <button type="submit">Add</button>
      </form>
      <p class="pkg-actions">
        <button id="pkgPullAll" type="button">Pull all</button>
      </p>
      <div id="pkgTable" class="pkg-table"></div>
      <div class="dlg-buttons">
        <button id="pkgClose">Close</button>
      </div>
    </dialog>
```

- [ ] **Step 2: Append dialog styles to `src/styles.css`**

```css
.pkg-status {
  color: var(--fg);
  font-size: 12px;
  margin: 4px 0;
  min-height: 1.4em;
  overflow-wrap: anywhere;
}
.pkg-add {
  display: flex;
  gap: 8px;
  margin: 8px 0;
}
.pkg-add input[type="text"] {
  flex: 1;
  min-width: 0;
}
.pkg-add #pkgNamespace {
  flex: 0 0 90px;
}
.pkg-actions {
  margin: 4px 0;
}
.pkg-table {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 4px 0;
  max-height: 40vh;
  min-width: 480px;
  overflow: auto;
}
.pkg-row {
  align-items: center;
  display: flex;
  gap: 8px;
}
.pkg-row .pkg-id {
  white-space: nowrap;
}
.pkg-row .pkg-origin {
  color: var(--fg);
  flex: 1;
  font-size: 12px;
  min-width: 0;
  opacity: 0.7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

- [ ] **Step 3: Export the unavailable marker from `src/preview.ts`**

Line ~104 currently reads `const TYPST_UNAVAILABLE_MARKER = "typst-preview-unavailable";`, add `export` (one marker definition per side, shared per the feature-gate decision):

```ts
export const TYPST_UNAVAILABLE_MARKER = "typst-preview-unavailable";
```

- [ ] **Step 4: Create `src/packages.ts`**

```ts
import {
  addPackage,
  listPackages,
  pullAllPackages,
  pullPackage,
  removePackage,
  type PackageInfo,
} from "./fileio";
import { TYPST_UNAVAILABLE_MARKER } from "./preview";

const NAMESPACE_RE = /^[a-z0-9_-]+$/;

export interface PackageDialogHooks {
  /** Called after any change that could affect compilation (add, pull, remove). */
  onPackagesChanged(): void;
}

interface Elements {
  dlg: HTMLDialogElement;
  status: HTMLDivElement;
  table: HTMLDivElement;
  form: HTMLFormElement;
  url: HTMLInputElement;
  namespace: HTMLInputElement;
}

function elements(): Elements {
  const byId = <T extends HTMLElement>(id: string): T =>
    document.getElementById(id) as T;
  return {
    dlg: byId("packageDialog"),
    status: byId("pkgStatus"),
    table: byId("pkgTable"),
    form: byId("pkgAddForm"),
    url: byId("pkgUrl"),
    namespace: byId("pkgNamespace"),
  };
}

function setStatus(status: HTMLDivElement, message: string): void {
  status.textContent = message;
}

async function reload(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  try {
    const packages = await listPackages();
    renderRows(elems, packages, hooks);
    setStatus(elems.status, packages.length === 0 ? "No packages installed" : "");
  } catch (err) {
    const message = String(err);
    setStatus(
      elems.status,
      message.includes(TYPST_UNAVAILABLE_MARKER)
        ? "Typst preview unavailable in this build"
        : message,
    );
  }
}

function renderRows(
  elems: Elements,
  packages: PackageInfo[],
  hooks: PackageDialogHooks,
): void {
  elems.table.replaceChildren();
  for (const pkg of packages) {
    const row = document.createElement("div");
    row.className = "pkg-row";

    const id = document.createElement("span");
    id.className = "pkg-id";
    id.textContent = `@${pkg.namespace}/${pkg.name}:${pkg.version}`;
    row.append(id);

    const origin = document.createElement("span");
    origin.className = "pkg-origin";
    origin.textContent = pkg.origin ?? "-";
    origin.title = pkg.description ?? "";
    row.append(origin);

    const pull = document.createElement("button");
    pull.type = "button";
    pull.className = "pkg-pull";
    pull.textContent = "Pull";
    pull.disabled = pkg.origin === null;
    pull.onclick = () => void pullOne(elems, pkg, hooks);
    row.append(pull);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "pkg-remove";
    remove.textContent = "Remove";
    remove.onclick = () => void removeOne(elems, pkg, remove, hooks);
    row.append(remove);

    elems.table.append(row);
  }
}

async function pullOne(
  elems: Elements,
  pkg: PackageInfo,
  hooks: PackageDialogHooks,
): Promise<void> {
  try {
    const out = await pullPackage(pkg.namespace, pkg.name, pkg.version);
    setStatus(
      elems.status,
      out || `@${pkg.namespace}/${pkg.name}:${pkg.version} pulled`,
    );
    await reload(elems, hooks);
    hooks.onPackagesChanged();
  } catch (err) {
    setStatus(elems.status, String(err));
  }
}

async function removeOne(
  elems: Elements,
  pkg: PackageInfo,
  button: HTMLButtonElement,
  hooks: PackageDialogHooks,
): Promise<void> {
  if (button.dataset.armed !== "true") {
    button.dataset.armed = "true";
    button.textContent = "Confirm?";
    window.setTimeout(() => {
      button.dataset.armed = "false";
      button.textContent = "Remove";
    }, 3000);
    return;
  }
  try {
    await removePackage(pkg.namespace, pkg.name, pkg.version);
    setStatus(elems.status, `Removed @${pkg.namespace}/${pkg.name}:${pkg.version}`);
    await reload(elems, hooks);
    hooks.onPackagesChanged();
  } catch (err) {
    setStatus(elems.status, String(err));
  }
}

async function addFromForm(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  const url = elems.url.value.trim();
  const namespace = elems.namespace.value.trim() || "local";
  if (url === "") {
    setStatus(elems.status, "Enter a git URL");
    return;
  }
  if (!NAMESPACE_RE.test(namespace)) {
    setStatus(elems.status, "Invalid namespace (lowercase letters, digits, -, _)");
    return;
  }
  try {
    const info = await addPackage(url, namespace);
    setStatus(elems.status, `Added @${info.namespace}/${info.name}:${info.version}`);
    elems.url.value = "";
    await reload(elems, hooks);
    hooks.onPackagesChanged();
  } catch (err) {
    setStatus(elems.status, String(err));
  }
}

async function pullAll(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  try {
    const results = await pullAllPackages();
    const failed = results.filter((r) => !r.ok);
    const summary =
      failed.length === 0
        ? results.length === 0
          ? "No git packages to pull"
          : `Pulled ${results.length} package(s)`
        : `${results.length - failed.length} pulled, ${failed.length} failed: ` +
          failed
            .map((f) => `@${f.namespace}/${f.name}:${f.version} (${f.message})`)
            .join("; ");
    setStatus(elems.status, summary);
    if (results.length > 0) {
      await reload(elems, hooks);
      hooks.onPackagesChanged();
    }
  } catch (err) {
    setStatus(elems.status, String(err));
  }
}

export function openPackagesDialog(hooks: PackageDialogHooks): void {
  const elems = elements();
  void reload(elems, hooks);
  elems.form.onsubmit = (event) => {
    event.preventDefault();
    void addFromForm(elems, hooks);
  };
  document.getElementById("pkgPullAll")!.onclick = () => void pullAll(elems, hooks);
  document.getElementById("pkgClose")!.onclick = () => elems.dlg.close();
  elems.dlg.showModal();
}
```

- [ ] **Step 5: Add the menu item in `src/menu.ts`**

Add to the `MenuActions` interface (~line 9-33):

```ts
  managePackages(): void;
```

Add a menu item to the File menu items array right after the `closeFolder` item (~line 52):

```ts
      await MenuItem.new({ id: "packages", text: "Typst packages…", action: actions.managePackages }),
```

- [ ] **Step 6: Wire the action in `src/main.ts`**

Add the import with the other module imports:

```ts
import { openPackagesDialog } from "./packages";
```

In the actions object passed to `setupMenu` (~line 520), add (next to `togglePreview`, which already uses `renderPreviewNow(getText(activeTab().view))` - mirror it):

```ts
        managePackages: () =>
          openPackagesDialog({
            onPackagesChanged: () => {
              if (isPreviewVisible()) renderPreviewNow(getText(activeTab().view));
            },
          }),
```

Ensure `isPreviewVisible` and `renderPreviewNow` are imported from `"./preview"` (`renderPreviewNow` already is, for `togglePreview`; add `isPreviewVisible` if missing).

- [ ] **Step 7: Write the dialog tests**

Create `src/__tests__/packages.test.ts` (the `@vitest-environment jsdom` pragma on line 1 is required, the repo's DOM tests all carry it; there is no global jsdom config):

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args: unknown) => invokeMock(cmd, args),
}));

import { openPackagesDialog } from "../packages";

const onPackagesChangedMock = vi.fn();

const DIALOG_HTML = `
  <dialog id="packageDialog">
    <h3>Typst packages</h3>
    <div id="pkgStatus" class="pkg-status"></div>
    <form id="pkgAddForm" class="pkg-add">
      <input id="pkgUrl" type="text" />
      <input id="pkgNamespace" type="text" value="local" />
      <button type="submit">Add</button>
    </form>
    <button id="pkgPullAll">Pull all</button>
    <div id="pkgTable"></div>
    <button id="pkgClose">Close</button>
  </dialog>
`;

const PACKAGES = [
  {
    namespace: "local",
    name: "hello",
    version: "0.1.0",
    origin: "https://example.com/hello.git",
    description: "Says hello",
  },
  { namespace: "local", name: "plain", version: "0.2.0", origin: null, description: null },
];

function open(): HTMLDialogElement {
  document.body.innerHTML = DIALOG_HTML;
  const dlg = document.getElementById("packageDialog") as HTMLDialogElement;
  // Assign rather than spy, so this works whether or not the test DOM
  // implements <dialog> methods.
  dlg.showModal = () => {};
  dlg.close = () => {};
  openPackagesDialog({ onPackagesChanged: onPackagesChangedMock });
  return dlg;
}

function status(): string {
  return (document.getElementById("pkgStatus") as HTMLDivElement).textContent ?? "";
}

function rows(): HTMLElement[] {
  return Array.from(document.getElementById("pkgTable")!.children) as HTMLElement[];
}

function submitForm(): void {
  document
    .getElementById("pkgAddForm")!
    .dispatchEvent(new Event("submit", { cancelable: true }));
}

beforeEach(() => {
  invokeMock.mockReset();
  onPackagesChangedMock.mockClear();
});

describe("packages dialog", () => {
  it("renders installed packages and disables pull for non-git rows", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[0].textContent).toContain("@local/hello:0.1.0");
    expect(rows()[0].textContent).toContain("https://example.com/hello.git");
    expect((rows()[0].querySelector(".pkg-pull") as HTMLButtonElement).disabled).toBe(false);
    expect((rows()[1].querySelector(".pkg-pull") as HTMLButtonElement).disabled).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("list_packages");
  });

  it("shows the unavailable notice for the lite-build marker", async () => {
    invokeMock.mockRejectedValueOnce(
      "typst-preview-unavailable: Typst preview is not available in this build",
    );
    open();
    await vi.waitFor(() => expect(status()).toContain("Typst preview unavailable"));
  });

  it("adds a package from the form and refreshes the preview", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce({
      namespace: "local",
      name: "new",
      version: "0.2.0",
      origin: "https://example.com/new.git",
      description: null,
    }); // add_package
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value =
      "https://example.com/new.git";
    submitForm();

    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("add_package", {
        url: "https://example.com/new.git",
        namespace: "local",
      }),
    );
    await vi.waitFor(() => expect(status()).toContain("Added @local/new:0.2.0"));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });

  it("rejects an invalid namespace before invoking", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value = "https://example.com/x.git";
    (document.getElementById("pkgNamespace") as HTMLInputElement).value = "Bad/NS";
    submitForm();

    await vi.waitFor(() => expect(status()).toContain("Invalid namespace"));
    expect(invokeMock).toHaveBeenCalledTimes(1); // only list_packages
  });

  it("surfaces add errors in the status line", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    invokeMock.mockRejectedValueOnce("git not found: No such file or directory");
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value = "https://example.com/x.git";
    submitForm();

    await vi.waitFor(() => expect(status()).toContain("git not found"));
  });

  it("pulls a row and shows git output", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce("Already up to date."); // pull_package
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (rows()[0].querySelector(".pkg-pull") as HTMLButtonElement).click();

    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("pull_package", {
        namespace: "local",
        name: "hello",
        version: "0.1.0",
      }),
    );
    await vi.waitFor(() => expect(status()).toBe("Already up to date."));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });

  it("summarizes pull-all results including failures", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce([
      { namespace: "local", name: "hello", version: "0.1.0", ok: true, message: "Already up to date." },
      { namespace: "local", name: "bye", version: "0.1.0", ok: false, message: "merge conflict" },
    ]); // pull_all_packages
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    document.getElementById("pkgPullAll")!.click();

    await vi.waitFor(() => expect(status()).toContain("1 pulled, 1 failed"));
    expect(status()).toContain("merge conflict");
  });

  it("requires a second click to remove", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce(undefined); // remove_package
    invokeMock.mockResolvedValueOnce([]); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    const remove = rows()[0].querySelector(".pkg-remove") as HTMLButtonElement;
    remove.click();
    expect(invokeMock).toHaveBeenCalledTimes(1); // armed, nothing invoked
    expect(remove.textContent).toBe("Confirm?");

    remove.click();
    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("remove_package", {
        namespace: "local",
        name: "hello",
        version: "0.1.0",
      }),
    );
    await vi.waitFor(() => expect(status()).toContain("Removed @local/hello:0.1.0"));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });
});
```

- [ ] **Step 8: Verify**

Run: `npm test -- packages`
Expected: all `packages dialog` tests pass.
Run: `npm test`
Expected: full suite passes.
Run: `npm run build`
Expected: tsc passes with no type errors.
Smoke check (optional, if a display is available): `npm run tauri dev`, open File → Typst packages…, verify the dialog opens and lists installed packages.

- [ ] **Step 9: Commit**

```bash
git add index.html src/styles.css src/packages.ts src/preview.ts src/menu.ts src/main.ts src/__tests__/packages.test.ts
git commit -m "feat(typst): add Typst packages dialog"
```

---

### Task 4: Docs and catalogs

**Files:**
- Modify: `README.md` (feature section near the Typst preview docs)
- Modify: `CHANGELOG.md` (`[Unreleased]` → `Added`)
- Modify: `AGENTS.md` (component table row)
- Create: `docs/artifacts/choices/2026-12-14-typst-package-manager-git-shell-decision.md`
- Modify: `docs/artifacts/choices/index.md` (one new row, matching the existing format)

**Depends:** Task 3

**Interfaces:**
- Consumes: the shipped behavior (File → "Typst packages…" dialog; add by git URL into the Typst data dir as `@<namespace>/<name>:<version>`; per-row and pull-all `git pull`; two-step remove).
- Produces: documentation only.

- [ ] **Step 1: README section**

Read `README.md` to find where Typst preview is described and add a short section nearby:

```md
## Typst packages

Manage local Typst packages from **File → Typst packages…**: paste a git URL to
clone a package into Typst's package directory, pull the latest changes with
git, or remove packages. The repository needs a `typst.toml` at its root; the
namespace defaults to `local`:

```typst
#import "@local/hello:0.1.0": hello
#hello()
```

Adding or pulling a package recompiles the preview immediately. Requires git
on your PATH.
```

- [ ] **Step 2: CHANGELOG entry**

Under the existing `## [Unreleased]` section (Keep a Changelog; create it at the top if absent), add under `### Added`:

```md
- Typst local package manager (File → Typst packages…): list packages in
  Typst's package directory, add new ones by git URL, `git pull` them
  (individually or all at once), and remove them.
```

- [ ] **Step 3: AGENTS.md component table**

Add one row to the Components table (near the Preview row):

```md
| Package manager | `src/packages.ts`, `src-tauri/src/pkg_cmds.rs` | Typst local package list/add/pull/remove |
```

- [ ] **Step 4: Decision record**

Create `docs/artifacts/choices/2026-12-14-typst-package-manager-git-shell-decision.md`:

```md
# Typst package manager: git via shell-out

- Date: 2026-12-14
- Status: accepted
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
```

Append one row to `docs/artifacts/choices/index.md` following its existing row format, pointing at the new file.

- [ ] **Step 5: Verify and commit**

Run: `npm test` (unchanged code, must still pass) and `cd src-tauri && cargo test`.
Expected: both pass.

```bash
git add README.md CHANGELOG.md AGENTS.md docs/artifacts/choices/2026-12-14-typst-package-manager-git-shell-decision.md docs/artifacts/choices/index.md
git commit -m "docs(typst): document the Typst package manager"
```

---

## Final verification (orchestrator, after all tasks)

- `cd src-tauri && cargo test` - full Rust suite green.
- `cd src-tauri && cargo check --no-default-features` - lite build compiles with stubs.
- `npm test` - full frontend suite green.
- `npm run build` - tsc clean.
- `git log --oneline main..feat/typst-packages` shows the docs commit + one commit per task.
