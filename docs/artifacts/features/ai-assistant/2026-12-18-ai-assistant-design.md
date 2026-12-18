# AI assistant - design

- **Date:** 2026-12-18
- **Status:** approved design (brainstorm answers locked below)
- **Feature folder:** `docs/artifacts/features/ai-assistant/`

## Summary

Add an AI assistant to Klad: a chat panel docked on the right with an agent loop that can read and list project files, propose edits (each edit gated behind an approve/reject diff dialog), and compile Typst to see diagnostics. When the project is a Typst project, a built-in Typst skill is injected into the system prompt. Provider support covers two protocols - OpenAI-compatible chat completions and Anthropic Messages - both called directly from the frontend via `fetch`.

## User-approved decisions (brainstorm)

| Decision | Choice |
|---|---|
| Provider protocols | **Both**: OpenAI-compatible `/chat/completions` and Anthropic `/v1/messages`, picked via settings dropdown |
| HTTP layer | **Frontend fetch** (CSP is already `null` in `tauri.conf.json`); no new Rust dependencies |
| Agent edits | **Review each edit**: every edit/write shows a diff in a modal dialog; nothing is applied without approval |
| API key storage | **localStorage settings** (same as all Klad settings; plaintext, local single-user app) |
| Typst skill | **Built-in, auto-injected** when the project is Typst, plus a compile tool |
| Chat UI | **Right dock panel**, collapsible/resizable like the preview pane |

## Approaches considered

- **HTTP in Rust backend (reqwest + Tauri events for streaming)** - rejected: adds `reqwest`/`tokio` deps, a Rust SSE parser, and event plumbing; CSP is disabled already and the key is stored in localStorage either way, so the webview boundary buys nothing here. Zero backend changes is a major win: `main.rs`, `fileio.ts`, `capabilities/default.json`, `tauri.conf.json`, `package.json`, `Cargo.toml` all stay untouched.
- **Direct-apply edits (undo-able, autosave)** - rejected by user in favor of review-gate. Safer default for a note editor; the agent loop simply receives a "user rejected" tool result and can adapt.
- **OpenAI-compatible only** - rejected by user; both protocols requested. Cost: two adapters behind one small interface, sharing a common SSE parser and conversation model.
- **Diff via npm dependency (`diff`/jsdiff)** - rejected: house style is dependency-light (cf. choice records "no fs plugin", "git via shell-out"). A prefix/suffix-trim + LCS line diff (~100 lines, guarded) covers review-dialog needs.

## Carried constraints from choice records

- No AI/LLM-related decision records exist; nothing supersedes.
- "No fs plugin" philosophy: existing custom commands (`read_file`, `save_file`, `list_dir`) are unrestricted by design; **path confinement policy lives in the frontend tools layer**, not the backend.
- Dialog handler convention: property-assigned handlers (`dlg.onclick = ...`), no `addEventListener` accumulation (2026-12-16 decision).
- New dialog/panel buttons consume the shared control classes (`.btn`, `.btn.primary`, `.btn.danger`, `.btn.small`).
- Settings parsing is strict with clamps (existing `parseSettings` style).

## Architecture

New frontend-only module group `src/ai/`:

```
src/ai/
  types.ts          # shared contracts: ConvoMessage, ToolDef, ToolCall, LlmClient, ToolRuntime
  sse.ts            # generic SSE stream parser (AsyncGenerator<SseEvent>)
  diff.ts           # line diff (prefix/suffix trim + LCS, guarded) + unified hunks
  providers/
    openai.ts       # OpenAI-compatible adapter (request build + stream consume)
    anthropic.ts    # Anthropic Messages adapter (request build + stream consume)
  tools.ts          # tool schemas + execution: path confinement, validation, gating
  typstskill.ts     # built-in Typst skill text (constant)
  prompts.ts        # base system prompt + Typst skill injection
  agent.ts          # agent loop: stream → tool calls → tool results → repeat; abort
  chat.ts           # conversation state + message rendering (markdown via schets adapter)
  panel.ts          # chat panel DOM behavior (send/stop/new-chat/settings buttons)
  approval.ts       # edit-approval dialog controller (diff view → approve/reject)
  settingsDialog.ts # AI settings dialog controller
  runtime.ts        # ToolRuntime implementation wired to main.ts internals
```

**Data flow:** user types in `#assistant` panel → `agent.ts` builds conversation + system prompt (`prompts.ts`, Typst skill if active) → provider adapter builds request → `fetch` (streaming) → SSE events parsed → text deltas rendered live in chat → assistant message ends with tool calls → `tools.ts` executes (reads instant; edit/write gated via `approval.ts`) → tool results appended → next round until no tool calls or cap. `runtime.ts` applies approved edits through the tab system (open tab → CodeMirror dispatch → save), so edits are undo-able in the editor and encoding/EOL round-trip through the existing `save_file` path.

**No backend changes.** All needed commands exist: `read_file`, `save_file`, `list_dir`, `compile_typst`.

## Components

### 1. Settings (`src/settings.ts`)

`Settings` gains an `ai` field:

```ts
export interface AiProviderSettings { baseUrl: string; apiKey: string; model: string }
export interface AiSettings { provider: "openai" | "anthropic"; openai: AiProviderSettings; anthropic: AiProviderSettings }
```

Defaults: `provider: "openai"`, `openai.baseUrl: "https://api.openai.com/v1"`, `anthropic.baseUrl: "https://api.anthropic.com"`, models and keys `""`. `parseSettings` handles the new field strictly in house style: unknown provider value → default `"openai"`; strings trimmed; clamps `baseUrl ≤ 200`, `apiKey ≤ 400`, `model ≤ 100` chars; missing/malformed `ai` object → defaults (existing settings files keep loading).

### 2. Shared types (`src/ai/types.ts`)

```ts
export type ToolCall = { id: string; name: string; args: unknown }            // args = parsed JSON
export type ConvoMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean }
export interface ToolDef { name: string; description: string; parameters: object }  // JSON Schema
export interface SseEvent { event: string; data: string }
export interface LlmClient {
  buildRequest(convo: ConvoMessage[], system: string, tools: ToolDef[]): { url: string; headers: Record<string, string>; body: unknown }
  consume(body: ReadableStream<Uint8Array>, onText: (delta: string) => void): Promise<ConvoMessage> // returns the assistant message
}
export interface ToolRuntime {
  listDir(path: string): Promise<{ name: string; path: string; isDir: boolean }[]>
  readFile(path: string): Promise<{ text: string; encoding: string; eol: string }>
  requestEdit(edit: { path: string; oldText: string; newText: string; isNewFile: boolean }): Promise<{ approved: boolean; error?: string }>
  compileTypstProject(): Promise<{ errors: { message: string; line?: number; file?: string }[]; pages: number }>
}
```

### 3. SSE parser (`src/ai/sse.ts`)

`readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent>` - buffers the stream, splits events on blank lines, parses `event:` and `data:` lines, ignores comments and keep-alive pings. JSON parsing is left to the provider adapters.

### 4. Diff (`src/ai/diff.ts`)

`lineDiff(oldText: string, newText: string): DiffLine[]` with `DiffLine { kind: "add" | "del" | "ctx"; text: string }`. Algorithm: trim common prefix/suffix lines, LCS on the middle; if the middle exceeds 1500 lines on either side, fall back to one whole-file del/add pair (guard). `toUnifiedHunks(lines: DiffLine[], context: number): DiffLine[][]` groups hunks with context lines for the approval dialog.

### 5. Provider adapters

**`providers/openai.ts`** - `POST {baseUrl}/chat/completions`, header `Authorization: Bearer {apiKey}`. Body: `{ model, stream: true, messages, tools }`. Messages: system prompt as `{role:"system"}`; assistant tool calls as `tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }]`; tool results as `{role:"tool", tool_call_id, content}`. Tools as `{ type: "function", function: { name, description, parameters } }` (schema field is `parameters`). No token-limit field sent (compat servers differ; server defaults apply). Stream: `chat.completion.chunk` deltas; `delta.tool_calls[]` fragments accumulated **by `index`** (concatenate `function.arguments` strings, take first `id`/`name`); `data: [DONE]` terminates. Finish with tool calls → assistant message carries `toolCalls` (arguments JSON.parse'd, parse failure → tool result error).

**`providers/anthropic.ts`** - `POST {baseUrl}/v1/messages`. Headers: `x-api-key`, `anthropic-version: 2026-10-21` (pinned), `anthropic-dangerous-direct-browser-access: true` (enables browser CORS). Body: `{ model, max_tokens: 8192, stream: true, system, messages, tools }` - system prompt is the top-level `system` field; **do not send `temperature`/`top_p`/`top_k`** (removed under version 2026-10-21). Tools as `{ name, description, input_schema }`. Assistant messages with tool calls become content blocks `[{type:"text"},{type:"tool_use", id, name, input}]`; consecutive tool results merge into one user message with `tool_result` blocks first (`{tool_use_id, content, is_error?}`). Stream: `content_block_start` (tool_use id+name) + `content_block_delta` (`text_delta` / `input_json_delta.partial_json` accumulated) + `message_delta` (`stop_reason: "tool_use"`).

Both adapters expose one `LlmClient`; `agent.ts` selects by `settings.ai.provider`. Provider-agnostic errors: non-2xx → read body for an error message; network/CORS failure → friendly bubble (see Error handling).

### 6. Tools (`src/ai/tools.ts`)

Tool set (JSON Schema descriptions written for the model, including the path rules):

| Tool | Behavior |
|---|---|
| `list_files` | Recursive walk from workspace root via `runtime.listDir`; skips dot-entries, `node_modules`, `target`; depth ≤ 8; ≤ 400 entries (then a `…truncated` marker). Without a root: returns open tab paths. |
| `read_file(path)` | Confined read via `runtime.readFile`. Content > 120 KB → error telling the model to use `edit_file` with unique snippets. |
| `edit_file(path, old_text, new_text)` | Read (confined); `old_text` must occur **exactly once** (0 → "not found", >1 → "not unique, add more surrounding lines"); then `runtime.requestEdit` (approval gate). Approved → "applied"; rejected → isError result "user rejected this edit". |
| `write_file(path, content)` | If file exists: full-replace diff through the same gate. New file: all-add diff through the gate. |
| `compile_typst()` | Only declared when the Typst context is active. Returns `errors[]` (message/line/file) + page count via `runtime.compileTypstProject`. |

**Path confinement (frontend policy layer):** paths resolve against the workspace root when one is open (relative or absolute-under-root; `..` escapes rejected). Without a root, only paths matching an open tab are allowed. `resolveToolPath(input, root, openPaths)` in `tools.ts`, unit-tested.

Execution: `executeTool(name, args, runtime)` → `{ content: string; isError?: boolean }`. Tool errors are returned as tool results (the model can recover), never thrown into the UI.

### 7. Typst skill + system prompt (`src/ai/typstskill.ts`, `src/ai/prompts.ts`)

`TYPST_SKILL`: a curated constant (~120 lines) covering Typst 0.15 essentials - markup vs code vs math mode, `#set` vs `#show`, labels/refs, `#import` (local + `@preview` packages), page setup, tables/grids, common pitfalls (show-rule ordering, scoping) - plus Klad specifics: the project root is the workspace folder, dirty buffers are included in compiles, diagnostics carry 1-based line numbers, and the model should call `compile_typst` to verify after edits.

**Activation rule** (computed per send): active or any open tab matches `/\.(typ|typst)$/i` **or** the `list_files` walk finds a `.typ` file under the root. When active, `compile_typst` is added to the tool list and `TYPST_SKILL` is appended to the base system prompt (identity, path rules, tool guidance, "propose one edit per tool call, verify with compile_typst").

### 8. Agent loop (`src/ai/agent.ts`)

`runAgentTurn(convo, userText, deps, signal)` - appends the user message, then rounds of: build request → `fetch(url, {headers, body, signal})` → adapter `consume` streaming text into the chat UI → if the assistant message has tool calls, execute sequentially (edit/write await approval) and append tool results → next round. Stops when: no tool calls, a round fails (provider error → error bubble, loop halts), `AbortSignal` aborts (Stop button; shown as "stopped", not an error), or **12 tool rounds** cap (error bubble noting the cap). Conversation sent to the provider is capped at the **last 50 messages**.

### 9. Chat UI (`src/ai/chat.ts`, `src/ai/panel.ts`)

Panel markup in `index.html`, docked between `#editor` and `#preview`:

```html
<div class="pane-handle" id="assistant-handle"></div>
<section id="assistant" hidden>
  <!-- header: title, New chat (.btn.small), AI settings (.btn.small), Close -->
  <div id="assistant-msgs"></div>
  <!-- input row: textarea, Send (.btn.small.primary), Stop (.btn.small, hidden while idle) -->
</section>
```

- `uilayout.ts` gains `--assistant-w`, the `#assistant-handle` splitter (same pointer-capture pattern, bounds via a pure `assistantBounds` helper), and `assistantWidth` persisted in the existing `"klad-ui"` localStorage entry (parse tolerates old data without the new field → default 320 px, clamped 220–600). Visibility is owned by the panel's `setVisible` (mirroring how `src/preview.ts` owns preview visibility).
- Toggle from the View menu (checkable item next to the preview toggle, native Tauri menu in `src/menu.ts`) with accelerator `Ctrl+Shift+A` (verified free against the menu accelerators, the `window` keydown reroutes in `main.ts:665-695`, and the CodeMirror keymap).
- Rendering: user messages plain text; assistant messages rendered as Markdown through the existing schets adapter (same path as the preview, sanitized); re-render throttled (rAF/50 ms) during streaming. Tool calls/results render as collapsed `<details>` rows. Error bubbles reuse the preview error-bar styling (theme vars, not new color tokens).
- Send disabled while a turn runs; Stop aborts; New chat clears the conversation (in-memory only - no persistence, scope decision).

### 10. Edit approval (`src/ai/approval.ts`)

`<dialog id="aiEditDialog">` in `index.html`: title = file path, body = unified diff (monospace, `.diff-add`/`.diff-del` rows with theme-safe translucent tints; new files show all-add), buttons Approve (`.btn.primary`) / Reject (`.btn.danger`). Property-assigned handlers per the dialogs convention; resolves a promise. On approve, `runtime.ts` applies the edit through the tab system:

1. Tab open for the path → replace `oldText` range via `EditorView.dispatch` with the `programmatic` annotation (undo-able) → save via the existing save path (encoding/EOL respected).
2. Not open → `openPath(path)` first, then the same.
3. New file → create a tab carrying the path + UTF-8/LF meta, `setText(content)`, save.

Saving immediately keeps the on-disk state consistent so `compile_typst` reflects the edit (the review gate already made the user the authority).

### 11. AI settings dialog (`src/ai/settingsDialog.ts`)

`<dialog id="aiDialog">`: provider `<select>` (OpenAI-compatible / Anthropic), per-provider fields - base URL, model, API key (`type="password"`) - shown/hidden by provider, Save (`.btn.primary`) / Cancel. Opened from the same menu as font/theme settings and from the panel header. Saves through `saveSettings`. Includes a hint line: direct `api.openai.com` calls are blocked by CORS from desktop webviews - use OpenRouter, Ollama (`OLLAMA_ORIGINS`), or LM Studio (enable CORS) for the OpenAI protocol; Anthropic works directly.

## Error handling

| Case | Behavior |
|---|---|
| Missing API key / model | Error bubble: "Configure AI settings first (menu → AI settings…)" |
| HTTP non-2xx | Error bubble with status + provider error body excerpt |
| Network/CORS failure | Error bubble: "Request failed (network or CORS). Note: api.openai.com blocks direct browser calls - use an OpenAI-compatible endpoint that allows CORS (OpenRouter, Ollama, LM Studio)." |
| Tool errors (path outside root, oldText not unique, >120 KB read) | Returned to the model as `isError` tool results; loop continues |
| Edit rejected | Tool result "user rejected this edit"; loop continues (model may re-propose or stop) |
| Stop pressed | AbortController; bubble "stopped"; conversation keeps partial assistant text |
| Round cap (12) | Error bubble noting the cap |

## Security & privacy

- API key is plaintext in localStorage - user-approved trade-off, consistent with every other Klad setting; documented in README.
- The agent can only touch paths under the workspace root (or open tabs); confinement is enforced in `tools.ts` before any read/write.
- No edits land without the approval dialog. No telemetry; the only network calls go to the configured endpoint.

## Testing

No Rust changes → frontend Vitest only (jsdom pattern, per-module test files in `src/__tests__/`):

- `settings.test.ts`: new `ai` field parsing, defaults, clamps, malformed input, legacy settings without `ai`.
- `sse.test.ts`: event splitting, multi-line data, comments, `[DONE]`.
- `diff.test.ts`: identical, insert, delete, replace, prefix/suffix trim, guard fallback.
- `ai-openai.test.ts` / `ai-anthropic.test.ts`: request bodies (headers incl. Anthropic CORS header + pinned version, tool schema field names, tool-result message shapes), stream consumption from a mocked `ReadableStream` (tool-call fragment accumulation, `[DONE]`, `input_json_delta`).
- `ai-tools.test.ts`: path confinement (root/no-root/`..`), list walk with mocked `listDir`, edit uniqueness, size cap, compile gating.
- `ai-agent.test.ts`: full loop with a fake `LlmClient` (tool call → approval → tool result → final answer), rejection path, round cap, abort.
- `ai-approval.test.ts` / `ai-panel.test.ts`: dialog approve/reject wiring, panel toggle, send/stop state.

Verification commands: `npm test`, `npx tsc --noEmit` (no Rust changes, but `cd src-tauri && cargo test` stays green trivially).

## Catalogs & docs (AGENTS.md "Adding features" checklist)

| Catalog | Change |
|---|---|
| `src-tauri/src/main.rs` | **None** (no new commands) |
| `src/fileio.ts` | **None** (wrappers exist) |
| `src-tauri/tauri.conf.json` | **None** (CSP already `null`) |
| `src-tauri/capabilities/default.json` | **None** (app commands ungated) |
| `package.json` / `src-tauri/Cargo.toml` | **None** (no new dependencies) |
| `index.html` | Assistant panel section, `#aiEditDialog`, `#aiDialog` |
| `src/styles.css` | Panel + dialog styles using shared control classes and theme vars |
| `README.md` | Features bullet + new `## AI assistant` section (setup, CORS caveat, review gate, Typst context); rename dev-workflow section `## AI assistance` → `## AI development workflow` to avoid confusion |
| `CHANGELOG.md` | `[Unreleased]` Added entries |
| `AGENTS.md` | Component table row for `src/ai/` |

## Versioning

Canonical source `src-tauri/tauri.conf.json` → `version`. Expected bump at release: **minor** (0.17.0 → 0.18.0); sync targets `package.json` + `src-tauri/Cargo.toml`. Release cutting stays deliberate (documenter at close-out).

## Out of scope (YAGNI)

- Session persistence of conversations; multi-conversation tabs.
- Per-workspace skill overrides; user-editable skills.
- Token/cost accounting, request queuing, retry/backoff.
- Inline/completion (ghost text) editing; selection-aware tools.
- Images/attachments in chat; non-streaming mode.
- Backend HTTP client or OS keychain storage.
