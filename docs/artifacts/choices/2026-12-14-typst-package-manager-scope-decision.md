# Typst package manager scope: fixed action set, no version pinning

- Date: 2026-12-14
- Status: active
- Source: docs/artifacts/features/typst-packages/2026-12-14-typst-package-manager-design.md

## Choice
The Typst package manager ships exactly five actions (list, add, pull, pull all,
remove) over the default Typst data dir, and each install's version is fixed by
the repository's own `typst.toml`; there is no version pinning, no typst-universe
browsing or search, and no branch switching.

## Alternatives rejected
- Version pinning or a multi-version picker: the `<ns>/<name>/<version>` layout
  already holds several versions side by side; `git pull` is the update path and
  remove + add is the downgrade path, so an install matrix would add UI without
  new capability.
- Browsing or managing `@preview` universe packages: `typst-kit`'s downloader
  already fetches and caches registry packages on first import; duplicating it
  would grow the binary against the release-profile-slimming decision.
- Branch switching, submodules, or a git-authentication UI: the user's own git
  config, SSH keys, and credential helpers already handle these; a UI would
  duplicate them.

## Revisit when
Users need reproducible documents pinned to exact package versions across
machines, or the typst universe exposes an API that makes in-app search worth
its weight.
