# Theme wiring: string setting, synchronous built-in boot, Theme menu item with Ctrl+Shift+L

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-design.md (Settings change, UI), 2026-12-16-color-themes-plan.md Tasks 3 and 7, 2026-12-16-color-themes-report.md

## Choice

`Settings.theme` is a plain `string` (default `"light"`), widened from the
old `"light" | "dark"` union; parse accepts any non-empty trimmed string up
to 60 chars. Resolution happens at boot and in the dialog, not at parse
time: unknown ids are not a parse error and fall back to Light silently.

Boot order is two-stage in `src/main.ts`:

- A built-in theme applies synchronously at module scope (`isBuiltinId`
  check, no I/O), so the very first paint already carries the stored
  palette.
- Custom themes are resolved with one `await applyStoredTheme()` (which
  awaits `loadCustomThemes()`) before the first editor is created.

The menu: the old "Dark Theme" `CheckMenuItem` (with its `toggleTheme(on)`
action and the `checked` state plumbed from `main.ts`) is replaced by a
plain "Theme…" `MenuItem` in the View menu that calls `chooseTheme()` and
opens the theme dialog. It reuses the `CmdOrCtrl+Shift+L` accelerator (no
other item owned it). Deleting the active theme falls back to Light and
persists the fallback.

## Alternatives rejected

- Keeping a boolean dark-mode toggle next to the theme id: rejected; one id
  string is the whole setting, and a check item cannot represent four-plus
  themes.
- A dedicated new accelerator or none: not needed; `CmdOrCtrl+Shift+L` was
  unowned and the spec left the choice to the executor.
- Resolving the theme at settings-parse time: rejected; parse stays dumb and
  the fallback policy lives where the theme list is known (boot, dialog).

## Revisit when

- The menu grows another theme-adjacent entry (for example an
  appearance-follows-OS toggle): revisit whether "Theme…" becomes a submenu.
- Boot needs theming before module scope (for example a splash screen):
  the two-stage split already covers it; keep the built-in-first rule.
