# Schets 0.1.0 plot object-gate gap: pinned as a skipped test, fix lands upstream

- Date: 2026-12-15
- Status: resolved (schets v0.1.1 ships the object-only plot-fence JSON gate; klad synced in ee1b198)
- Source: docs/artifacts/features/schets/2026-12-15-schets-migration-design.md §5.1 (user decision 2026-12-15), 2026-12-15-schets-migration-plan.md Task 4, 2026-12-15-schets-migration-report.md

## Choice

schets 0.1.0 renders valid-but-non-object plot-fence JSON (`"x"`, `[1,2]`, `5`) as an empty chart; klad's pre-migration renderer answered it with `plot-error` + visible source. The gap is pinned, not patched: `src/__tests__/plot.test.ts` carries the skipped case `it.skip("schets 0.1.0 gap: non-object plot JSON must render plot-error (un-skip after schets adds the object gate and klad bumps the dep)")`; the object gate itself belongs in the schets repo (a separate run, new version), after which klad bumps the `schets` dependency and un-skips the test. klad-side syntax is never patched for this (one-grammar rule); the delta is recorded in `CHANGELOG.md` under `[Unreleased]` as a Known issue.

## Alternatives rejected

- Patching the object gate into klad's adapter: rejected - a grammar fork; the mount/route logic lives in `schets/plot`.
- Re-baselining the test to expect an empty chart: rejected - it would bless a wrong render (silent blank plot) instead of an error state.
- Dropping the test instead of skipping it: rejected - the skip carries the un-skip instruction and is the only executable pin on the follow-up.
- Fixing schets inside the klad migration: rejected - scope; the spec keeps any schets-repo change out of klad runs.

## Resolution

Resolved 2026-12-17: schets v0.1.1 (published 2026-12-17) ships the object-only plot-fence JSON gate; klad bumped the dependency, un-skipped the pinned test, and dropped the Known-issues CHANGELOG entry in `ee1b198`.

## Revisit when

- schets ships an object-only gate for plot-fence JSON: bump `schets` in `package.json`, un-skip the pinned test, and drop the Known-issues CHANGELOG entry. (Fired 2026-12-17; see Resolution.)
