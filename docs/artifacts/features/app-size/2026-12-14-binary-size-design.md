# Klad binary size: slimming + optional-Typst lite build

- **Status:** approved (approach A), pending implementation
- **Date:** 2026-12-14
- **Baseline:** `src-tauri/target/release/klad` = 55,304,632 bytes (~55.3MB, matches the reported Windows installed size)

## Problem

Klad installs at ~55MB on Windows. Measured breakdown of the release binary:

| Component | ~Size | Source |
|---|---|---|
| Typst compiler code (`typst`, `typst-kit`, `typst-ide`, icu, comemo, transitive) | 30–36MB | typst 0.14.2 CLI is ~46.2MB for comparison (typst#7045) |
| Embedded fonts (`typst-assets` `fonts` feature) | 9.7MB raw via `include_bytes!` | 17 font files: Libertinus Serif, NewCM10, NewCMMath, DejaVu Sans Mono |
| TLS/package-download chain (`system-downloader` → openssl, native-tls, ureq, env_proxy) | 2–4MB | typst-kit feature graph |
| Tauri 2 runtime | 5–8MB | baseline Tauri 2 Windows app ≈ 3MB |
| Frontend dist (embedded, compressed) | 1–2MB | `dist/` = 3.2MB raw, already Vite code-split |

The release profile only sets `strip = true` and `lto = "thin"`; the standard size knobs are missing.

**Superseded estimate:** `docs/artifacts/features/typst/2026-08-10-typst-single-file-preview-design.md:235` assumed typst adds "~5-15MB... acceptable for a desktop notepad". Reality is ~50MB. That stance is superseded by this measurement; the documenter annotates it at close-out.

## Goal

1. Slim the single full build via Cargo release-profile knobs (no behavior change).
2. Make the Typst stack a default-on cargo feature so a **klad-lite** build (no Typst preview, ~10MB) can be produced with `--no-default-features`.

## Non-goals

- No sidecar engine / stdio protocol / runtime-loadable plugin (reverses the recorded "embedded-compile, no server" stance, `typst-webui-parity` design; large re-architecture).
- No NSIS installer checkbox shipping both binaries (custom NSIS template fork, installer download ≈ sum of both variants).
- No changes to embedded fonts, `@preview` package downloads, or frontend bundling.
- No CI changes: `.github/workflows/release.yml` keeps building the full flavor; the lite flavor is documented as a local build. Wiring lite into release automation is a separate later decision.
- No `.typ` file-association change: lite builds keep the association and syntax highlighting (highlighting is frontend-only, `src/highlight.ts`).

## Decisions carried forward (from `docs/artifacts/choices/` and feature docs)

- `PreviewCache` stays managed state behind a generation counter (2026-12-12 preview-cache-generation decision) - the cache type remains unconditional in `main.rs`.
- Active tab is the compile entry (2026-09-30) and the dirty-buffer overlay behavior (2026-09-30) - both frontend-side, unaffected.
- Embedded compile, no server/WASM - reaffirmed by choosing feature gating over a sidecar.
- User choices this session: keep `@preview` in-app downloads; `opt-level = "s"` then verify speed.

## Design

### 1. Release profile - `src-tauri/Cargo.toml`

```toml
[profile.release]
strip = true        # already present
lto = true          # fat LTO (was "thin")
codegen-units = 1
opt-level = "s"
panic = "abort"
```

- `panic = "abort"` is the Tauri-recommended setting; cargo ignores it for test profiles, so `cargo test` is unaffected.
- Per-crate `opt-level = 3` overrides for hot typst crates (e.g. `typst-layout`) are **deferred**: only add if preview latency visibly regresses (see Verification).
- Expected effect: 10–25% off compiled-code mass. Build time increases (fat LTO, 1 codegen unit) - accepted.

### 2. Typst feature gate

`src-tauri/Cargo.toml`:

```toml
[features]
default = ["typst"]
typst = ["dep:typst", "dep:typst-assets", "dep:typst-svg", "dep:typst-layout", "dep:typst-kit", "dep:typst-ide"]

[dependencies]
typst = { version = "0.15.1", optional = true }
typst-assets = { version = "0.15.1", features = ["fonts"], optional = true }
typst-svg = { version = "0.15.1", optional = true }
typst-layout = { version = "0.15.1", optional = true }
typst-kit = { version = "0.15.1", features = ["system-packages", "universe-packages", "system-downloader"], optional = true }
typst-ide = { version = "0.15.1", optional = true }
```

`src-tauri/src/typst_compile.rs`:

- Module, command signatures, and the `PreviewCache` type stay **unconditional** so `main.rs` (module decl, `.manage(...)`, `generate_handler![...]` entries) compiles unchanged - no macro gymnastics.
- Real bodies (`FontBook` setup, `SystemPackages`, compile, SVG, jump logic, inline tests) move behind `#[cfg(feature = "typst")]`.
- Under `#[cfg(not(feature = "typst"))]` the three commands (`compile_typst`, `typst_jump_from_click`, `typst_jump_from_cursor`) return an error carrying the stable marker string `typst-preview-unavailable`. `PreviewCache` compiles to an empty stub.

Build flavors:

- Full: `cargo tauri build` (default features) - Typst preview included.
- Lite: `cargo tauri build --no-default-features` - no Typst preview, expect ~8–12MB.

### 3. Frontend degradation - preview pane

In `src/preview.ts` (`renderTypstNow`, where `compileTypst` is invoked): catch rejections from `compileTypst`; if the message contains `typst-preview-unavailable`, show "Typst preview is not available in this build." by reusing the existing preview error bar with a single synthetic error (no file/line). Other rejections propagate as today. Jump commands are only reachable from a live preview, so marker handling on `compile_typst` suffices. Full builds never produce the marker; their behavior is unchanged.

### 4. Catalog updates (per AGENTS.md)

- `src-tauri/Cargo.toml`: feature/optional deps (above).
- `main.rs`: no changes.
- `src/fileio.ts`: no changes (error path handled at call site).
- `tauri.conf.json`: no changes (associations intentionally kept in lite).
- `capabilities/default.json`: no changes (no typst-specific permissions).
- `package.json`: no changes.
- `README.md`: document the lite build command and the two flavors.
- `CHANGELOG.md`: `[Unreleased]` - performance (smaller binary) + feature (lite build flavor).
- AGENTS.md component table: no change (same module, gated).

## Error handling

- Lite stubs return a stable, documented marker string; frontend matches on it. Marker lives in one constant in `typst_compile.rs` (commented as a cross-boundary contract).
- Everything else: unchanged behavior in full builds.

## Testing / verification

Commands (from AGENTS.md): `npm test` and `cd src-tauri && cargo test`, plus flavor-coverage builds:

1. `cd src-tauri && cargo test` - full feature set, green.
2. `cd src-tauri && cargo test --no-default-features` - lite flavor compiles; remaining fs tests green (typst inline tests are cfg'd out; the marker contract is covered by the frontend unavailable-notice test).
3. `cd src-tauri && cargo build --release` (default features) - record binary size vs 55,304,632 baseline.
4. `cd src-tauri && cargo build --release --no-default-features` - record lite binary size (expect ~8–12MB).
5. `npm test` + `npm run build` - frontend unaffected.
6. Typst compile timing before/after the profile change: time the existing typst compile test at release (`cargo test --release` filtered to it, timed with `time`), run **twice on each side and compare the cached second runs** so rebuild time never pollutes the signal; baseline recorded before touching the profile. If preview latency regresses more than ~1.5×, add per-crate `opt-level = 3` overrides for the hot typst crates (`typst-layout`, `typst-eval`) and re-measure.
7. User smoke test on Windows before release: live preview latency feel, lite build opens/edits/saves `.typ` with highlighting and shows the unavailable message when toggling preview.

## Versioning

Canonical source `src-tauri/tauri.conf.json` → `version`. Expected bump at release: **minor (0.11.0)** - the lite build flavor is a new capability; the size cut is a performance improvement. Final call at release cutting.

## Approaches considered

- **A (chosen): profile slimming + cargo feature gate.** Moderate effort, no protocols, no installer hacks; two artifacts per release.
- **B: profile slimming only.** Rejected: user wants a no-Typst option; deferring loses nothing but delays.
- **C: sidecar engine process (spawned `klad-typst`, JSON over stdio).** Rejected: re-architects compile/cache/jump across a process boundary, needs version handshake, reverses recorded "embedded-compile, no server" decision.
- **NSIS installer checkbox picking one of two binaries.** Rejected: ships both binaries (download ≈ sum), custom NSIS template fork to maintain across Tauri upgrades.
- **Font trimming / system fonts / WOFF2 recompression.** Rejected: breaks rendering guarantees (math font required); recompression adds a decoder dep for ~4MB.
- **Dropping `@preview` downloader.** Rejected by user: keeps typst CLI parity.
