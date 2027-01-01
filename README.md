# Klad

Simple cross-platform Notepad replacement (Windows + Linux) with live Markdown preview. Tauri 2 + CodeMirror 6.

## Features

- Classic Notepad workflow: one window, one file, instant startup
- Find/replace, go-to-line, word wrap, zoom, font choice
- Line numbers in the gutter for every file type, plus syntax highlighting for Typst and Markdown source
- Encodings: UTF-8 (±BOM), UTF-16 LE/BE, legacy (windows-125x); CRLF/LF switching
- Live split Markdown preview (GFM) for `.md` files - KaTeX math (`$...$` / `$$...$$`), Mermaid diagrams, interactive 2D function plots (` ```plot `) and 3D surface/line/vector plots (` ```plot ` with `"type": "surface" | "line" | "vector"`, rendered with plotly), two-column layouts (` ```columns `), image scaling (`{N%}`), citation and wikilink chips (`[local:…]` / `[[…]]`), relative image paths resolved against the open file, and YAML frontmatter rendered as a table - all via the shared [schets](https://www.npmjs.com/package/schets) note-syntax package
- Live Typst preview (embedded `typst` compile, SVG per page) for `.typ`/`.typst` files - full package support (`@preview` download + local packages), see [Typst preview](#typst-preview)
- **Typst packages** - manage local packages from **File → Typst packages…**: add by git URL, pull updates, remove; see [Typst packages](#typst-packages)
- Multi-file projects via `File > Open Folder…` - sidebar file tree; Typst `#import`/`#include` and assets (e.g. `#image`) resolve against the folder, including unsaved edits in other tabs
- **AI assistant** - chat with an agent that reads and edits your project files; every edit is shown as a diff for approval, and Typst projects get Typst-aware context and compile checks.
- **Recent Folders** - the File menu lists your 10 most recently opened workspace folders; picking one switches the workspace instantly. Folders that no longer exist are pruned from the list with a note in the status bar.
- Welcome page with quick actions and recent folders when no note is open
- Resizable sidebar and preview columns (drag the handles between panes, double-click to reset) and `View > Toggle Sidebar` to collapse the tree; widths persist across restarts
- Live CSV table preview for `.csv` files (delimiter auto-detected, first row as header)
- Opens anything Notepad opens: `.txt` `.md` `.log` `.ini` `.cfg` `.typ` `.typst` `.csv`

## Editor

- Line numbers in the gutter for every file type.
- Syntax highlighting for Typst and Markdown source, colored by the current
  theme; see [Themes](#themes). The Typst palette follows typst.app; the dark
  palette is derived from it, since typst.app's dark colors are not public.

## Themes

Pick a color theme from **View → Theme…** (`Ctrl+Shift+L`). Four themes ship
built in: Light, Dark, Solarized Light, and Gruvbox Dark. The selection is
remembered across restarts.

### Custom themes

**Theme… → New…** opens a palette editor with live preview: every change
restyles the app while you type, and Cancel reverts to the theme you came
from. The editor covers all 26 theme colors: backgrounds, panels, borders,
accent, hover, gutter, caret, selection, the eight syntax tokens, and the
error colors.

Custom themes are stored as JSON files in the app data `themes/` directory
(one file per theme, named after the theme). **Import…** adds a theme file
from disk and **Export…** writes the selected theme to a file, so themes can
be shared. **Delete** removes a custom theme; deleting the theme in use falls
back to Light.

A theme file looks like this (all 26 color keys are required, each a
`#rrggbb` hex color):

```json
{
  "format": 1,
  "name": "My Theme",
  "appearance": "dark",
  "colors": {
    "bg": "#282828", "panel-bg": "#32302f", "fg": "#ebdbb2", "fg-muted": "#a89984",
    "border": "#3c3836", "accent": "#83a598", "hover-bg": "#3c3836", "code-bg": "#32302f",
    "heading-border": "#504945",
    "gutter-bg": "#1d2021", "gutter-fg": "#928374", "gutter-active-bg": "#32302f",
    "gutter-active-fg": "#d5c4a1", "caret": "#ebdbb2", "selection-bg": "#44403d",
    "tok-keyword": "#fb4934", "tok-string": "#b8bb26", "tok-number": "#d3869b",
    "tok-function": "#83a598", "tok-interpolated": "#d3869b", "tok-escape": "#8ec07c",
    "tok-comment": "#928374", "tok-mono": "#a89984",
    "err-bg": "#3d2e2e", "err-border": "#cc241d", "err-fg": "#fb4934"
  }
}
```

The Typst preview paper stays white in every theme, by design.

## Install

Grab the installer from the Releases page:
- Windows: `Klad_x.y.z_x64-setup.exe` (per-user, no admin needed)
- Debian/Ubuntu: `klad_x.y.z_amd64.deb` → `sudo apt install ./klad_x.y.z_amd64.deb`
- Other Linux: `klad_x.y.z_amd64.AppImage` → `chmod +x` and run

## Make Klad your default editor

**Windows:** Settings → Apps → Default apps → Klad → add `.txt`, `.md`, `.log`, `.ini`, `.cfg`, `.typ`, `.typst`, `.csv`.
(Or right-click a file → Open with → Choose another app → Klad → Always.)

**Linux:**
```sh
xdg-mime default klad.desktop text/plain
xdg-mime default klad.desktop text/markdown
```

## Typst preview

Opening a `.typ`/`.typst` file shows a live preview next to the editor: the
embedded `typst` compiler runs as you type and renders one SVG per page.
Compile errors appear on a slim bar atop the preview pane while the last good
preview stays visible.

Not available in klad-lite builds (`--no-default-features`): the preview
pane then shows a notice instead. Editing, saving, and syntax highlighting
of `.typ` files keep working.

### Zoom

The Typst preview zooms on its own, independent of the editor zoom:

- The zoom controls live in a slim bar pinned to the top of the preview pane;
  the bar never scrolls with the document.
- The bar holds `-`, the current scale (`Fit` or `NNN%`), `+`, and `Fit`.
- Ctrl+wheel over the render zooms in and out.
- Zoom changes animate briefly instead of snapping; the pages are scaled, not
  re-rendered, so zooming stays smooth on long documents.
- `Fit` is the default: the pages scale to the width of the preview pane and
  re-fit when the pane is resized. The zoom level is kept across restarts.

On Linux, WebKitGTK does not forward trackpad pinch to the page, so pinch is
not available; use the bar or ctrl+wheel.

### Jump to source

- Click rendered text to move the cursor to the matching source line; that line
  flashes briefly.
- Text that comes from an imported file jumps into that file: Klad opens it, or
  switches to the tab that already has it open.
- `Ctrl+J` (or `View > Jump to Preview`) scrolls the render to the position of
  the cursor, where a marker flashes.

### Scrolling

The preview keeps its own scroll position: scrolling the editor does not move
the preview, and recompiling keeps the preview where it was. After an edit, the
edited location is brought into view. The Markdown preview no longer follows
the editor's scroll position either.

Drag with the mouse or pen to pan the Typst render (the cursor shows grab); a
plain click still jumps to the source, a drag does not.

### Packages

`#import` works for both registry and local packages:

- **`@preview` packages** (e.g.
  `#import "@preview/fletcher:0.5.8" as fletcher: diagram, node, edge`) are
  downloaded from packages.typst.org on first use and cached on disk. The
  first compile of a new package takes a moment; afterwards it is instant.
  Klad only ever contacts packages.typst.org, and only for `@preview` imports.
- **Local packages** resolve from the standard Typst package directories -
  the same ones the `typst` CLI uses, so installed packages are shared:

| OS | Lookup order |
|---|---|
| Linux | `$XDG_DATA_HOME/typst/packages` (else `~/.local/share/typst/packages`), then `$XDG_CACHE_HOME/typst/packages` (else `~/.cache/typst/packages`) |
| Windows | `%APPDATA%\typst\packages`, then `%LOCALAPPDATA%\typst\packages` |

Any namespace works for local packages (`@local` is the convention). Directory
layout:

    <packages-dir>/<namespace>/<name>/<version>/
    ├── typst.toml   # [package] with name, version, entrypoint
    └── lib.typ

Example: `~/.local/share/typst/packages/local/mylib/0.2.0/` is imported as
`#import "@local/mylib:0.2.0": ...`.

Offline, cached packages keep working; an uncached `@preview` import shows a
clean error in the preview error bar.

Klad can add, pull, and remove these local packages for you: see
[Typst packages](#typst-packages).

### Limitations

- Without an opened folder, no relative imports/includes of files next to
  the open document - the preview compiles the editor buffer only.
- Fonts are the embedded Typst set, not your system fonts.
- No PDF export.

## Typst packages

Manage local Typst packages from **File → Typst packages…**: paste a git URL to
clone a package into Typst's package directory, pull the latest changes with
git, or remove packages. The repository needs a `typst.toml` at its root; the
namespace defaults to `local`:

```typst
#import "@local/hello:0.1.0": hello
#hello()
```

Adding, pulling, or removing a package recompiles the preview immediately.
Requires git on your PATH.

## AI assistant

Klad has a built-in AI assistant panel (View → AI Assistant). The panel is a bottom
drawer under the editor and preview panes: drag the handle above it to change its
height, and toggle it from the View menu. The agent can list and read project files,
propose edits, and compile Typst to check its work. Provider settings live in
Format → AI Settings…, or in the Settings button in the assistant panel header.

- **Providers:** OpenAI-compatible endpoints (OpenRouter, Ollama, LM Studio, MiniMax,
  ...) and Anthropic. Configure base URL, model, and API key under AI settings; the
  in-app setup guide (Setup guide button in AI settings) lists tested endpoints.
- **CORS note:** Klad calls endpoints directly, so they must allow browser (CORS)
  requests. api.openai.com blocks them; use OpenRouter, Ollama (set `OLLAMA_ORIGINS` to
  allow Klad's origin), LM Studio (enable CORS), or Anthropic directly. MiniMax M Plan
  works over its OpenAI-compatible endpoint (`https://api.minimax.io/v1`) but not its
  Anthropic-compatible one. If a request fails with "Load failed", try the other
  provider protocol.
- **Edits are gated:** every edit or new file is shown as a diff in an approval dialog
  before anything is written. Approved edits open in an editor tab (undo-able) and are
  saved immediately so compile checks reflect them.
- **Token usage:** the panel header shows the chat's cumulative token usage
  ("in X · out Y", updated after every provider round, reset by New chat).
  Input tokens are summed over rounds: each tool round re-sends the context,
  so the total reflects what the provider bills. Endpoints that do not report
  usage leave the readout empty.
- **Typst projects:** when the open folder contains `.typ` files (or a Typst tab is open),
  a built-in Typst skill is added to the assistant's context and a `compile_typst` tool
  lets it verify its own edits.
- **File access:** with a folder open, the agent reaches the project files plus the file
  you are currently editing, even when that file lies outside the folder (the assistant is
  told which file is active). Without a folder, the files open in tabs remain accessible.
- **Privacy:** the API key is stored in Klad's local settings (localStorage, plaintext,
  same as all Klad settings). Requests go only to the endpoint you configure.

## Development

```sh
npm install
npm run tauri dev    # run
npm test             # frontend tests
cd src-tauri && cargo test   # backend tests
npm run tauri build  # local installer
npm run tauri build -- --no-default-features  # klad-lite: no Typst preview, much smaller
```

Releases: push a `v*` tag; CI builds Windows + Linux artifacts into a draft GitHub release.

## AI development workflow

- **AI involvement:** AI-driven
- **Method:** AI work is organized and professionally executed via a personal
  skill system: brainstorm > spec > plan > subagent execution > review.
  See the [skills repo](https://github.com/RubenVanDerVeen/skills) and
  [how the workflow is organized](https://github.com/RubenVanDerVeen/skills/blob/main/docs/workflows/workflow.md).

## License

MIT - see [LICENSE](LICENSE).
