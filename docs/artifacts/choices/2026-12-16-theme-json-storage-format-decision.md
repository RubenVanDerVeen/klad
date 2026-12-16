# Custom themes: strict format-1 JSON files in the app data themes dir, rescanned on every dialog open

- Date: 2026-12-16
- Status: active
- Source: docs/artifacts/features/themes/2026-12-16-color-themes-design.md (Theme file format, Storage & backend, Error handling), 2026-12-16-color-themes-plan.md Tasks 2 and 6, 2026-12-16-color-themes-report.md

## Choice

Custom themes are one JSON file per theme in `<app-data-dir>/themes/`, named
`<slug>.json` where the slug is `slugifyThemeName(name)` (lowercase,
non-alphanumeric runs collapse to a single hyphen, empty becomes `theme`).
Theme ids are these slugs; a stored id that no longer resolves (deleted or
renamed file) is not a parse error and falls back to Light silently.

Validation (`parseThemeFile`) is strict:

- `format` must be exactly `1`; `name` is 1-60 chars after trimming;
  `appearance` is `"light"` or `"dark"`.
- `colors` must contain exactly the 26 keys, each `#rrggbb`: no 3-digit
  form, no alpha, no named colors (native `<input type="color">` emits
  `#rrggbb`, so the strict round-trip is free).
- Extra `colors` keys are rejected (a typo must not silently no-op); extra
  top-level keys are ignored for forward compatibility.
- Reserved ids (`light`, `dark`, `solarized-light`, `gruvbox-dark`) cannot
  be taken by a custom theme name, case-insensitively.

Serialization is stable: `format`, `name`, `appearance`, then colors in
`COLOR_KEYS` order, 2-space indent, trailing newline; theme files are
written UTF-8, LF.

The theme dialog rescans the directory (list + read + validate) every time
it opens and after every save/import/delete; there is no boot-time cache and
the files are the single source of truth. Invalid files on disk are skipped
with `console.warn`. Import and export go through the native
`@tauri-apps/plugin-dialog` pickers, validate before writing, and block on
reserved or duplicate names.

## Alternatives rejected

- OS file association for `.json` theme files (double-click open): rejected
  non-goal; Import inside the app is the supported path.
- A boot-time theme cache or registry: rejected; rescan-on-open keeps the
  files authoritative and the boot path simple.
- Lenient validation (accept any hex form, default missing keys): rejected;
  a typo'd key must fail loudly, and the strict form is what makes
  round-trips lossless.

## Revisit when

- A new color key or a second appearance mode is added: bump the `format`
  version and decide the migration rule for existing files.
- The themes directory outgrows a flat scan (tens of files, theme packs):
  consider a manifest, not before.
