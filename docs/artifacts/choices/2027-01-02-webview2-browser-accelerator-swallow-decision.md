# WebView2 browser accelerator swallow: JS keydown reroute for Ctrl+Shift+A/M/L

- Date: 2027-01-02
- Status: active
- Source: docs/artifacts/features/keyboard-shortcuts/2026-08-02-keyboard-shortcuts-design.md (§5 Non-goals), src/main.ts window keydown reroute; upstream tauri#16306, WebView2Feedback discussion 5661

## Choice

WebView2 on Windows processes browser-feature accelerator keys host-side, before tao's Win32 `TranslateAccelerator` path ever reaches the muda menu accelerator table. `Ctrl+Shift+A/M/L` collide with Edge browser features (Search tabs, switch profile, paste-and-search), so the View-menu items they belong to - the AI assistant toggle, the Markdown preview toggle, and the "Theme…" dialog - never fired on Windows. Tauri does not expose `AreBrowserAcceleratorKeysEnabled` (upstream tauri#16306, WebView2Feedback discussion 5661), so the swallow cannot be switched off from app code.

The reroute lives in the frontend: the `window` `keydown` listener in `src/main.ts` handles `Ctrl+Shift+A/M/L` itself and calls the same menu action functions the menu items call. The branches are Shift-conditional, so plain `Ctrl+A`, `Ctrl+M`, and `Ctrl+L` are untouched. `rerouteCheckItem` flips the `CheckMenuItem` state before calling the action, so the View-menu checkmarks stay in sync with the panes they drive: the menu path reads the check state after Tauri flipped it, the reroute path has to do the flip itself.

Consequences:

- On Linux (WebKitGTK) the menu accelerator handles the keys and the keydown branch is a no-op duplicate, neutralized by `preventDefault()`.
- Any future menu accelerator that collides with an Edge browser shortcut has to be added to the reroute list; that list is the comment above the handler.
- The keyboard-shortcuts design doc's original "no browser default to intercept" claim for `Ctrl+Shift+M` / `Ctrl+Shift+L` was wrong and is corrected in §5 of that doc.

## Alternatives rejected

- Rust `with_webview` + `SetAreBrowserAcceleratorKeysEnabled` on the WebView2 controller: Tauri does not expose the setting, so it means reaching into the WebView2 COM controller from Rust - unexposed and hacky, and it would change browser behavior for the whole app instead of only the three colliding keys.

## Revisit when

Tauri exposes `AreBrowserAcceleratorKeysEnabled` (the Rust route is then the clean fix and this record is superseded), or a new browser-feature accelerator collides with a Klad menu item (then extend the reroute list in `src/main.ts`).
