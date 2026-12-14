# Typst stack is a default-on cargo feature; klad-lite builds without the preview

- Date: 2026-12-14
- Status: active
- Source: docs/artifacts/features/app-size/2026-12-14-binary-size-design.md (§2-3, Non-goals, Approaches considered), 2026-12-14-binary-size-plan.md (Tasks 2-3), 2026-12-14-binary-size-report.md

## Choice

The six typst crates in `src-tauri/Cargo.toml` (`typst`, `typst-assets`, `typst-svg`, `typst-layout`, `typst-kit`, `typst-ide`) are optional dependencies behind a default-on `typst` cargo feature; `cargo build --release --no-default-features` (or `npm run tauri build -- --no-default-features`) produces the klad-lite binary (~4.7 MB, ~88% smaller than the full build). Lite stubs for the three typst commands return `Err` carrying the stable marker string `typst-preview-unavailable`, duplicated as documented constants on both sides of the IPC boundary (`TYPST_UNAVAILABLE` in `src-tauri/src/typst_compile.rs`, `TYPST_UNAVAILABLE_MARKER` in `src/preview.ts`; change both together). The stubs keep the real command names, parameter names, and return types so Tauri's IPC arg matching and `generate_handler!` stay unchanged and `src-tauri/src/main.rs` compiles identically in both flavors. The frontend catches marker rejections in `renderTypstNow` and shows the unavailable notice by reusing the existing preview error bar (2026-11-09 error bar choice) with one synthetic error; non-marker rejections still propagate. The lite build keeps the `.typ`/`.typst` file association and syntax highlighting, since highlighting is frontend-only (`src/highlight.ts`). The release workflow (`.github/workflows/release.yml`) keeps shipping only the full flavor; lite is documented as a local build, and wiring it into release automation is a separate later decision.

## Alternatives rejected

- Sidecar engine process (spawned `klad-typst`, JSON over stdio): re-architects compile/cache/jump across a process boundary, needs a version handshake, and reverses the recorded "embedded-compile, no server" stance (typst-webui-parity design).
- NSIS installer checkbox shipping both binaries: custom NSIS template fork to maintain across Tauri upgrades, and the installer download grows to roughly the sum of both variants.
- Profile slimming only, no feature gate: no no-Typst option; the user explicitly wanted one.
- Frontend DOM notice built for the unavailable case: new chrome for one message; the error bar already exists, is closeable, and is cleared by the existing md/csv render paths.
- Font trimming, system fonts, or WOFF2 recompression: breaks rendering guarantees (the math font is required); recompression adds a decoder dependency for ~4MB.

## Revisit when

Release automation should ship the lite flavor as a second artifact (the recorded separate later decision), the marker string needs versioning or a structured DTO instead of substring matching, or a typst stack change makes the duplicated marker contract hard to keep in sync (then move the marker to a shared source both sides can be generated from).
