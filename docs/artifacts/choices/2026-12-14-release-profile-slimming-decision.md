# Release profile: fat LTO, one codegen unit, opt-level s, panic abort; no per-crate overrides

- Date: 2026-12-14
- Status: active
- Source: docs/artifacts/features/app-size/2026-12-14-binary-size-design.md (§1, Testing/verification), 2026-12-14-binary-size-plan.md (Task 1), 2026-12-14-binary-size-report.md

## Choice

`src-tauri/Cargo.toml` `[profile.release]` is `strip = true` (already present), `lto = true` (fat, was `"thin"`), `codegen-units = 1`, `opt-level = "s"`, and `panic = "abort"` (the Tauri-recommended size setting; cargo ignores `panic` for test profiles, so `cargo test` still links unwinding). Measured effect: full release binary 55,304,632 bytes (~55.3 MB, matching the reported Windows installed size) to ~38.8 MB, roughly 30% smaller, no behavior change. Per-crate `opt-level = 3` overrides for the hot typst crates (`typst-layout`, `typst-eval`) were deliberately NOT added: the compile-latency proxy is the cached second run of `cargo test --release compiles_trivial_doc` (first run may rebuild; comparing only cached second runs keeps rebuild time out of the latency signal), which measured 1.201 s at baseline vs 1.635 s after the profile change, 1.36x, under the 1.5x threshold. Release build wall time grew (2m05s to about 3m30s for the full build; the test rebuild went 1m13s to 4m53s), accepted per spec.

## Alternatives rejected

- Preemptive per-crate `opt-level = 3` overrides: the 1.5x threshold was not crossed; adding knobs without a measured regression is exactly what the spec said to defer (ponytail).
- `opt-level = "z"`: spec picked `"s"` (user choice); `"z"` can be slower still for little extra size.
- Keeping `lto = "thin"` and default codegen-units: leaves the standard size knobs unused, which was the entire point of the change.
- Dropping the `@preview` downloader or trimming fonts as size levers: rejected by the user and the spec (rendering guarantees, typst CLI parity); handled by the feature gate instead (2026-12-14-typst-cargo-feature-gate-decision.md).

## Revisit when

The Windows smoke test or real use reports preview latency regressing past the ~1.5x budget (then add `[profile.release.package.typst-layout]`/`[typst-eval]` `opt-level = 3` and re-measure with the same cached-second-run method), or a typst upgrade shifts compile cost enough to re-cross the threshold.
