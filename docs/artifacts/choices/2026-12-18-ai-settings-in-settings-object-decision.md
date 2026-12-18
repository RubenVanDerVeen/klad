# AI settings: both provider configs in the existing settings object

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

`Settings.ai` holds the provider pick plus both provider configs (`baseUrl`, `model`, `apiKey` each). `parseSettings` parses it strictly in house style: unknown provider value falls back to `"openai"`, strings are trimmed and clamped (baseUrl 200, model 100, apiKey 400), malformed or missing `ai` yields defaults so legacy settings files keep loading, and both `parseSettings` early returns rebuild a fresh `ai` object per load (the shallow spread of `DEFAULT_SETTINGS` would otherwise share one nested object across loads). The dialog (`src/ai/settingsDialog.ts`, `<dialog id="aiDialog">`, opened from Format -> AI Settings... and the panel header) edits and saves through `saveSettings`.

## Alternatives rejected

- A separate localStorage key for AI settings: fragments the settings model; the strict-parse-and-clamp machinery already exists in `src/settings.ts`.
- Per-provider plugin configs: two providers with three fields each; the flat `AiSettings` object is enough.

## Revisit when

Provider configs outgrow three fields (extra headers, sampling params) or a field needs secret handling (see the api-key-localstorage record); then the object shape is revisited with this record superseded.
