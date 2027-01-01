# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Commit messages follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/). Versions follow [SemVer 2.0.0](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Fixed

- Ctrl+Shift+A (AI assistant), Ctrl+Shift+M (Markdown preview) and Ctrl+Shift+L
  (Theme…) now work on Windows: WebView2 swallowed them as browser accelerator
  keys before the Tauri menu accelerator could see them, so the window keydown
  handler now reroutes them to the same actions the menu items call.

## [0.20.0] - 2027-01-01

### Added

- The AI assistant panel header shows the chat's cumulative token usage
  ("in X · out Y", input summed over every provider round) and resets it on
  New chat. Providers that do not report usage leave the readout empty.

## [0.19.1] - 2027-01-01

### Fixed

- AI file tools now work on Windows UNC and drive-letter project roots:
  `read_file`/`edit_file`/`write_file` pass OS-native paths to the backend instead
  of synthetic POSIX paths (previously every read failed with os error 3/123),
  and the absolute paths returned by `list_files` are accepted as-is.
- `write_file`/`edit_file` no longer report success when the underlying save
  fails: the save error is returned to the assistant and the file stays open as
  a dirty tab.

## [0.19.0] - 2026-12-31

### Added

- AI assistant panel: chat with an agent that reads project files, proposes edits
  (reviewed via a diff approval dialog), and compiles Typst to verify its work.
- OpenAI-compatible and Anthropic provider support with configurable base URL, model,
  and API key (AI settings dialog).
- Built-in Typst skill automatically injected when the project is a Typst project.
- In-app AI setup guide dialog (Setup guide button in AI settings) listing tested
  provider endpoints and CORS troubleshooting.

### Changed

- Provider-neutral network error hint in the AI assistant: if one provider protocol
  fails, try the other.
- The Typst preview zooms smoothly and without lag: the pages are scaled with
  a compositor transform instead of a per-page CSS `zoom`, so a zoom tick no
  longer re-lays out every rendered page. Ctrl+wheel is throttled to one step
  per animation frame, the zoom level is saved on a debounce instead of on
  every tick, and zoom changes animate over ~120 ms instead of snapping.
- Typst previews recompile faster after edits. The Rust compiler now keeps a
  per-project source session: unchanged files are not re-parsed, edited files
  are incrementally patched via the typst `Source::replace` API, and the
  standard library, font book, and package list are built once per process
  instead of once per compile. The preview side patches only the pages whose
  SVG output actually changed (byte-identical output skips the DOM entirely),
  and the edit-to-compile debounce drops from 400 ms to 250 ms.
- The AI assistant panel is now a resizable bottom drawer below the editor and
  preview panes, instead of a column squeezed between them.
- With a folder open, the AI assistant can also read and edit the file you are
  currently editing when it lies outside the folder, and it is told which file
  is active. Without a folder, files open in tabs remain accessible.

### Fixed

- Plot fences with valid-but-non-object JSON (e.g. `[1,2]`) render a plot
  error instead of an empty chart; the shared schets package is bumped to
  0.1.1, which carries the object gate.
- The File menu lists Recent Folders directly under Close Folder, above the
  Typst packages entry, matching the folder workflow order.
- The Typst preview zoom bar stays pinned to the top of the preview pane when
  zoomed past fit width: `.typst-doc` is now the scroll container and the
  zoom/error bars are static rows above it, instead of sticky strips that
  travelled horizontally with the paper.

## [0.17.0] - 2026-12-17

### Added

- Welcome page when no note is open: quick actions (New Note, Open File, Open
  Folder) and a recent-folders list, shown on a fresh start and after closing
  the last tab. The last-tab close no longer auto-creates an untitled note.

### Fixed

- The line/column indicator in the status bar is left-aligned again instead
  of sitting mid-bar.

## [0.16.0] - 2026-12-16

### Added

- The open file is highlighted in the sidebar file tree.

### Changed

- App-wide visual refresh: shared button, form field, and list-row styling
  with hover, focus, and active states across all dialogs, the Typst package
  manager, the theme picker and editor, tabs, the find/replace panel, and the
  preview zoom bar; dimmed dialog backdrop, styled dialog headers, and slim
  scrollbars.

## [0.15.0] - 2026-12-16

### Added

- Color theme system: built-in Light, Dark, Solarized Light, and Gruvbox Dark themes
  plus custom themes with a live-preview color editor; custom themes are portable
  JSON files stored in the app data `themes/` directory, with import and export
  via the Theme dialog.

## [0.14.0] - 2026-12-15

### Added

- 3D plot fences: ` ```plot ` payloads with `"type": "surface" | "line" | "vector"` render via plotly (new `plotly.js-gl3d-dist-min` dependency, lazy-loaded).
- Citation and wikilink chips (`[local:…]`, `[web:…]`, `[[…]]`) render as part of the shared schets grammar (inert anchors - klad adds no click resolution).
- MIT license.

### Changed

- Markdown, mermaid and plot rendering now come from the shared [schets](https://www.npmjs.com/package/schets) package (one grammar with hermes-console); the hand-rolled `src/render.ts` and `src/rich-blocks.ts` are gone.
- `marked` 15 → 18.
- Sanitization now uses schets' DOMPurify allowlist; the dead `target` attribute is no longer allowed.
- Plot and mermaid error/theme semantics unified with schets (case-insensitive fence keywords, multiline `$$` display math, single-sourced plot colors, 500-entry render cache).

## [0.13.0] - 2026-12-14

### Added

- Typst local package manager (File → Typst packages…): list packages in
  Typst's package directory, add new ones by git URL, `git pull` them
  (individually or all at once), and remove them.

## [0.12.0] - 2026-12-14

### Added

- File menu: "Recent Folders" submenu with the 10 most recently opened workspace folders; picking an entry switches the workspace, and missing folders are pruned with a status-bar note.

## [0.11.0] - 2026-12-14

### Added

- Klad-lite build flavor: `npm run tauri build -- --no-default-features`
  produces a much smaller binary without the Typst preview (about 4.7 MB
  instead of 38.8 MB). Editing and syntax highlighting of `.typ` files still
  work; the preview pane shows a "not available in this build" notice.

### Changed

- Smaller release binary: the release profile now uses fat LTO, a single
  codegen unit, `opt-level = "s"`, and `panic = "abort"` (about 55.3 MB →
  38.8 MB for the full build, roughly 30% smaller). Typst compile time stays
  in budget: the cached release test run went 1.201s → 1.635s (1.36×), under
  the 1.5× threshold, so no per-crate opt-level overrides were needed.

## [0.10.2] - 2026-12-14

### Added

- Typst preview zoom controls as a slim bar pinned to the top of the preview
  pane (typst.app style), no longer scrolling away with the document.

### Fixed

- The preview zoom bar used to move with the paper when panning a zoomed
  document horizontally.
- Ctrl+wheel over a Markdown or CSV preview silently changed the persisted
  Typst zoom; it is now ignored outside the Typst preview.

## [0.10.1] - 2026-12-13

### Fixed

- Typst syntax highlighting now matches typst.app: the `#` takes the color of
  what it introduces (keyword red for `#let`, function blue for `#figure`), and
  a method call like `#datetime.today().display()` colors `today` and
  `display` while plain field reads such as `x.y` stay default-colored.
- The Typst preview no longer clips the left edge of the page when zoomed
  past fit-width; the left edge is scroll-reachable.
- Dragging with the mouse or pen pans the zoomed Typst preview (grab cursor);
  a plain click still jumps to the source line, a drag does not. Touch
  scrolling is unchanged.
- The line number of the cursor line is highlighted in the gutter, in light
  and dark themes.
- With word wrap on, wrapped rows align at the source line's indent column,
  and toggling wrap off and on keeps wrapping and the indent in sync.

## [0.10.0] - 2026-12-12

### Added

- Independent zoom for the Typst preview: Ctrl+wheel over the render plus corner
  controls (−, %, +, Fit); defaults to fit-width and persists across restarts.
- Click rendered Typst text to jump to the source line (with a brief line flash);
  `View > Jump to Preview` (Ctrl+J) scrolls the render to the cursor's position.
- The Typst preview keeps its own scroll position across recompiles and no longer
  follows editor scrolling; after an edit the edited location is brought into
  view. The Markdown preview no longer follows editor scrolling either.
- Line numbers in the editor for all file types.
- Syntax highlighting for Typst (typst.app palette) and Markdown source, in light
  and dark themes.

## [0.9.0] - 2026-11-09

### Changed

- Typst compile errors now shown on a slim bar atop the preview pane.

## [0.8.0] - 2026-10-06

### Added

- Resizable sidebar and preview columns: drag the handles between panes to resize (double-click a handle resets to default width).
- Collapsible sidebar via `View > Toggle Sidebar`; the tree keeps its expansion state while hidden.

### Changed

- Panel layout (column widths and sidebar visibility) is persisted across restarts, stored under the `klad-ui` localStorage key.

## [0.7.2] - 2026-10-02

### Fixed

- Dark theme: the editor caret is now white in both the CodeMirror-drawn caret
  and the native caret path, fixing the near-invisible caret against the dark
  background.

## [0.7.1] - 2026-09-30

### Fixed

- Workspace file tree: expanding a subdirectory no longer corrupts the rows
  after it (hover selecting all children, clicks opening the wrong file, and
  rows disappearing on collapse).

## [0.7.0] - 2026-09-30

### Added
- Open Folder workspace (`File > Open Folder…`) with an interactive file-tree sidebar, remembered across sessions.
- Typst preview resolves project files: relative `#import`/`#include` and assets (e.g. `#image`) resolve against the opened folder, with unsaved changes in other tabs included live.

## [0.6.0] - 2026-09-26

### Added
- CSV table preview - opening a `.csv` file renders the buffer as a table with auto-detected delimiter (`,;\t|`), quoted-field support, and a 5,000-row preview cap
- Typst live preview now resolves `@preview` packages (downloaded from
  packages.typst.org on first use and cached, shared with the typst CLI)
  and local packages from the standard typst package directories.

## [0.5.0] - 2026-09-19

### Added
- Markdown preview: KaTeX math (`$...$`, `$$...$$`), Mermaid diagrams, interactive function plots (` ```plot `), two-column layouts (` ```columns `), image scaling (`{N%}`), relative image resolution against the open file, and YAML frontmatter rendered as a table

## [0.4.0] - 2026-09-16

### Added
- **Typst single-file live preview** - `.typ` and `.typst` files render a live SVG preview via embedded `typst` compile (single-file only: no `#include`/`#import`, no `@preview` packages, no system fonts). Auto-toggles alongside the existing Markdown preview; error banner shows compile errors while keeping the last-good render.

### Fixed
- Dark-mode selection and caret contrast in the editor.
- Typst error banner no longer appears on Markdown tabs.

---

## [0.3.0] - 2026-08-02

First tagged release (`v*` tag triggers CI to build Windows + Linux artifacts). Supersedes the untagged 0.2.0 version-string bump. Major shift from single-file to multi-tab editing.

### Added

- **Multi-tab editing** - multiple files open in one window with a tab bar; per-tab close with dirty-confirm; Next/Previous Tab cycling (`Ctrl+Tab` / `Ctrl+Shift+Tab`); Tabs menu.
- **Session restore** - unsaved untitled notes and unsaved edits to named files survive close/reopen, stashed inside Klad (never written to disk). Dirty buffers restore dirty; clean named files re-read from disk.
- **Hot exit** - closing the window silently stashes every dirty buffer, no save prompt. Per-tab close (`Ctrl+W`) keeps the classic prompt.
- **Restore on file-arg launch** - double-clicking a file when Klad isn't running opens it alongside the restored session, matching the already-running behavior.
- **Single-instance mode** - a second launch forwards its file path to the running instance and exits; no duplicate windows.
- **Dark theme** - light/dark preference with a View menu toggle (`Ctrl+Shift+L`); theme-aware CSS across editor, dialogs, and preview.
- Redesigned app icon (K document glyph).

### Fixed

- Keyboard shortcuts `Ctrl+N` / `Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` now fire on Windows (WebView2 had swallowed them as browser shortcuts before the menu accelerator could see them).
- Files loaded programmatically no longer show a false dirty dot on open.
- Hidden inactive editors no longer claim layout space on tab switch.

---

## [0.1.0] - 2026-07-17

Initial release: cross-platform Notepad replacement with live Markdown preview (Tauri 2 + CodeMirror 6).

### Added

- Classic Notepad workflow: one window, one file, find/replace, go-to-line, word wrap, zoom, font choice.
- Encoding support: UTF-8 (±BOM), UTF-16 LE/BE, legacy windows-125x via `chardetng`; CRLF/LF switching with byte-level round-trip tests.
- Live split Markdown preview (GFM via `marked` + `dompurify`) with auto-toggle for `.md`/`.markdown`.
- File associations: `.txt`, `.md`, `.log`, `.ini`, `.cfg`.
- CI release workflow (GitHub Actions): a `v*` tag builds NSIS (Windows), `.deb` + `.AppImage` (Linux) into a draft GitHub release.

---

[0.3.0]: #030---2026-08-02
[0.1.0]: #010---2026-07-17
[0.4.0]: #040---2026-09-16
[0.5.0]: #050---2026-09-19
[0.6.0]: #060---2026-09-26
[0.7.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.7.0
[0.7.1]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.7.1
[0.7.2]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.7.2
[0.8.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.8.0
[0.9.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.9.0
[0.10.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.10.0
[0.10.1]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.10.1
[0.10.2]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.10.2
[0.11.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.11.0
[0.12.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.12.0
[0.13.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.13.0
[0.14.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.14.0
[0.15.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.15.0
[0.16.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.16.0
[0.17.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.17.0
[0.19.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.19.0
[0.19.1]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.19.1
[0.20.0]: https://github.com/RubenVanDerVeen/klad/releases/tag/v0.20.0
