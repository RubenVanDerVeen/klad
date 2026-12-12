# Jump into an imported file opens or switches to that tab

- Date: 2026-12-12
- Status: active
- Source: docs/artifacts/features/typst-webui-parity/2026-12-12-typst-webui-parity-design.md (render-to-code jump), 2026-12-12-typst-webui-parity-report.md (Deviations and defaults)

## Choice

A click that resolves into an imported file (`JumpTarget.file` is a root-relative vpath) first looks for an open tab whose `meta.path` ends with that vpath and switches to it; otherwise it opens the file through the existing `openPath` flow under the workspace root. `openPath` gained a `quiet` flag for this path only: an unresolvable import (for example a file inside a package) is a silent no-op instead of an error dialog, while the normal open flow still shows its error dialog. After the tab is active, `utf8ToPos` places the cursor, scrolls it into view, and flashes the line. `file: null` targets the active tab (choice 2026-09-30 entry semantics).

## Alternatives rejected

- A dedicated `openFileAsTab` function: does not exist; `openPath` already is the path-to-tab open flow, so the flag is the smaller change.
- An error dialog on unresolvable imports: noise for package-internal sources that can never be opened.
- Always opening a new tab: duplicates tabs for files that are already open.

## Carried constraint

Imports resolve against the opened workspace folder root (choice 2026-09-30); without a folder there is nothing to resolve against, so imported-file jumps simply no-op.

## Revisit when

Package sources become locally resolvable, or jump targets outside the workspace root need a picker instead of a silent no-op.
