# AI file tools: correct path resolution and durable writes on UNC roots

- **Status:** locked
- **Date:** 2026-12-31
- **Source:** diagnostic report from a Windows session of the Klad AI assistant against the `lr-rp` project on a Nextcloud SMB share; recon by two explore agents (2026-12-31), code references verified verbatim.

## Problem

On Windows with a UNC workspace root
(`\\192.168.178.205\nextcloud\users\ruben\05_projects\Schoolwork\pre-master\p1\academic-research-skills\assignments\lr-rp`),
the AI assistant file tools are unusable:

- `list_files` works: full 78-file tree, correct absolute UNC paths (live disk enumeration, no cache).
- `read_file` fails for **every** path form tried (0/10).
- `write_file` reports success ("file created") but nothing lands on disk; a dirty phantom tab persists.
- `compile_typst` fails only because the active tab is Markdown - by design, not a bug.

## Evidence (preserved from the diagnostic report)

| # | Path form sent to `read_file` | Result |
|---|---|---|
| 1 | `config/config-general.typ` (project-relative, `/`) | os error 3 (path not found) |
| 2 | `config\config-general.typ` (project-relative, `\`) | os error 3 |
| 3 | `deliverables/literature-review/refs/literature-review.bib` | os error 3 |
| 4 | `tmp-klad-probe.txt` (root-level, freshly "written") | os error 3 |
| 5 | `/192.168.178.205/nextcloud/.../config-general.typ` (UNC, forward slashes) | os error 3 |
| 6 | `\192.168.178.205\nextcloud\...` (UNC, single leading backslash) | os error 3 |
| 7 | `\\192.168.178.205\nextcloud\...` (byte-identical to `list_files` output) | os error 3 |
| 8 | `C:\Users\ruben\Downloads\test.md` (active tab, Windows absolute) | os error 123 (invalid name syntax) |
| 9 | `C:\\Users\\ruben\\Downloads\\test.md` (escaped backslashes) | os error 123 |
| 10 | `active` (sentinel probe; no sentinel is documented in the tool schemas) | os error 3 |

## Root cause (confirmed against code)

All three symptoms trace to `src/ai/tools.ts`. The backend is exonerated: `read_file`/`save_file`/`list_dir` (src-tauri/src/fs_cmds.rs) take absolute path strings verbatim into raw `std::fs` - no joining, no canonicalization, no CWD resolution. `list_files` works because `listProjectFiles` (tools.ts:64-96) passes the root and backend-returned paths through unmangled; every other path-taking tool routes through `resolveToolPath` (tools.ts:44-60) and re-emits the path through `normalizePath` (tools.ts:20-33):

```ts
function normalizePath(p: string): string {
  const withSep = p.replace(/\\/g, "/");
  const abs = withSep.startsWith("/") ? withSep : "/" + withSep;
  const out: string[] = [];
  for (const part of abs.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") { if (out.length) out.pop(); continue; }
    out.push(part);
  }
  return "/" + out.join("/");
}
```

1. **Synthetic POSIX output handed to the OS.** `normalizePath` folds `\`→`/` and forces a leading `/`: `\\server\share\x` → `/server/share/x` (UNC prefix destroyed - split drops the empty segments), `C:\x` → `/C:/x`. These strings are passed verbatim to `invoke("read_file")`/`save_file`. On Windows, a single leading `/` resolves to the current drive's root (→ os error 3) and `/C:/x` is an invalid name (→ os error 123). This explains rows 1-6 and 8-9.
2. **Absolute detection misses UNC.** `resolveToolPath` treats input as absolute only when `p.startsWith("/")` or `/^[A-Za-z]:[\\/]/.test(p)` - `\\server\share` matches neither, so the byte-identical UNC path from `list_files` (row 7) gets concatenated onto the root; because `sameOrUnder` compares in the same mangled space, the doubled path still passes containment.
3. **Unverified writes.** `write_file` (tools.ts:233-247) resolves to the mangled path, the existence probe fails ⇒ `isNewFile = true`; after approval, `applyFileEdit` (src/main.ts:567-590) creates a tab with the mangled path (`dirty: true`) and calls `doSave()` (main.ts:527-543). `doSave` catches the `save_file` failure, shows an error dialog, and **swallows the exception**; `applyFileEdit` returns `true` unconditionally; the tool reports "file created". The dirty tab with the bogus path persists in session storage - the "phantom buffer".
4. **The `C:/` vs `C:\` "policy split" was a misreading.** There is exactly one policy gate (the `sameOrUnder` + activePath-equality branch in `resolveToolPath`, tools.ts:54-56) and it is slash-agnostic: both forms normalize identically. The observed asymmetry was the activePath-equality branch: the backslash form ran while `test.md` was the active tab (equality passed → mangled path hit the OS → error 123), the forward-slash probe ran against a non-active file after the phantom write had switched tabs (gate rejected). Both forms must behave identically after the fix; the regression matrix pins this.
5. **Dead case-fold.** `sameOrUnder`'s Windows case-insensitivity check (tools.ts:38, `/^[A-Za-z]:/.test(r)`) never matches because `r` is already normalized (`/C:/...`). Windows-style comparisons are effectively case-sensitive today.
6. **Active-tab "conflict"** (session context vs `list_files`): both read the same per-send snapshot; the disagreement came from `applyFileEdit`'s `appendAndActivate` switching the active tab mid-turn plus the phantom tab's mangled path looking inside-root. Largely self-resolves once paths are real; the per-turn snapshot staleness stays as accepted, documented behavior (decision-recorded).
7. **H2/H3 refuted:** enumeration is live disk per call (no cache, tree-scope decision), so a wrong share name or stale session cannot explain reads failing while `list_files` succeeds twice in a row.

## Carried constraints (decision records, read in full)

- **2026-12-31-ai-tool-path-active-file-decision (active):** reachable set = under root (`sameOrUnder`) or the active tab's file (equality after the shared normalization); rootless exact-or-suffix match unchanged; enforcement lives in `resolveToolPath` in `src/ai/tools.ts`; backend commands stay unrestricted. **This record pins "the same `normalizePath` used elsewhere" as the comparison form - the fix changes what the resolver *returns* (OS-native) while keeping the comparison semantics, so this record is superseded in part at close-out.**
- **2026-12-18-ai-review-gated-edits-decision (active):** `edit_file`/`write_file` never write directly; approved edits apply through the tab system and save immediately via `save_file`. The fix keeps this flow entirely; only the save **result** must propagate.
- **2026-09-30-workspace-arch-custom-commands-decision (active):** custom unrestricted commands, no fs plugin, no new dependencies, no capability changes - no backend changes.
- **2026-12-18-ai-zero-new-dependencies-decision (active):** `package.json` and `Cargo.toml` unchanged.
- **2026-12-14-recent-folders-mru-decision (active):** roots stored verbatim (no canonicalization) - the resolver must accept the verbatim OS-native root string, whatever its separator style.
- **2026-12-16-shared-basename-helper-decision (active):** no new `src/paths.ts` for insufficient content; the path-policy family's home is `src/ai/tools.ts` per the active-file decision. Not triggered: this fix adds policy semantics, not a general path utility.
- **README (AI assistant section):** promises "the agent reaches the project files plus the file you are currently editing, even when that file lies outside the folder" and approved edits "are saved immediately" - the fix makes these claims true on UNC/drive-letter roots; wording needs no change (verify at close-out).

## Approaches

- **A (chosen): frontend-only fix in `src/ai/tools.ts` + save-result propagation in `src/main.ts`.** `resolveToolPath` keeps one slash-folded comparison space for policy (existing `normalizePath`) but returns OS-native path strings; `doSave`/`applyFileEdit` propagate the real save outcome; tools report failures as error results. Honors every carried decision; backend, IPC surface, deps, and catalogs untouched; fully unit-testable on Linux with string-level Windows paths.
- **B (rejected): root-aware path resolution in the Rust commands.** Contradicts the workspace-arch trust model (policy must stay in the frontend tools layer - it is the AI's reach definition), forks confinement across the FFI boundary, larger blast radius (commands, capabilities review, Rust tests).
- **C (rejected): canonicalize/normalize roots at storage time.** Contradicts the verbatim-roots MRU decision, ripples through tree/recents/session restore, and still would not fix drive-letter/absolute *input* mangling.

## Design

### Resolver contract (`resolveToolPath`, `src/ai/tools.ts`)

Signature and call sites unchanged (`string | null` return; `null` = rejected, message via existing `outsideMsg`).

**Comparison space** (unchanged `normalizePath`): backslash-folding, forced leading `/`, `.`/`..` segment resolution - used for `sameOrUnder`, active-tab equality, rootless tab matching, and deriving the under-root suffix. Case-insensitive comparison when the **raw root** is Windows-style (starts with `\\`, `//`, or a drive letter) - this replaces the dead fold check and makes `/^[A-Za-z]:/`-style logic actually work.

**Absolute detection** (for skipping the root join): `^[A-Za-z]:[\\/]` (drive letter, both slash styles), `^\\\\` (UNC backslash), `^//` (UNC forward-slash), `^/` (POSIX), and any input with a leading `\` (report form 6). A leading backslash marks the input as absolute-shaped - this is what keeps the single-backslash UNC form from being spliced onto the root a second time. Root-relative input carries no leading separator.

**Rooted resolution algorithm:**

1. Comparison form `nInput` = `normalizePath(input)` when absolute-shaped, else `normalizePath(rootRaw + "/" + input)` (join-then-normalize preserves today's `..`-escape rejection: escapes land outside the root's normalized form and are rejected unless they equal the active file).
2. If `nInput` is under `normalizePath(root)` (case-folded when the root is Windows-style): return **`rootRaw` (verbatim) + separator + suffix**, where suffix = the `nInput` segments below the root prefix, joined with `\` when the root is Windows-style, `/` otherwise. Input casing is preserved in the suffix (Windows filesystems are case-insensitive; POSIX roots stay exact-case and case-sensitive).
3. Else if `activePath` is set and `nInput` equals `normalizePath(activePath)`: return **`activePath` verbatim** - the tab's stored path is a real, working OS path by construction.
4. Else return `null`.

**Rootless mode:** unchanged - the exact-or-suffix match against open tab paths returns the matched tab's stored path (already OS-native).

`list_files` is untouched: it already passes native paths. The `sameOrUnder` export keeps its signature (panel/prompt consumers pass raw paths and only feed the comparison).

### Save verification (`src/main.ts`, `src/ai/runtime.ts`, `src/ai/tools.ts`)

- `doSave()` returns `Promise<boolean>` (the `showError` dialog on failure stays, so the manual save UX is unchanged; callers that ignore the return are unaffected).
- `applyFileEdit` (main.ts:567-590) returns the real outcome of both branches: `openPath`/`readFile` failure ⇒ `false`; `await doSave()` result propagated. It no longer reports success when the disk write failed.
- `src/ai/runtime.ts` `requestEdit` already surfaces the `deps.applyEdit` result - the executor verifies its exact shape and propagates failures.
- `write_file` (tools.ts:233-247) checks the edit result: rejected ⇒ existing "user rejected" error; apply/save failure ⇒ `isError` result carrying the reason; verified save ⇒ "file created" / "file updated". `edit_file` gets the same treatment for its apply/save outcome. No success claim without a verified save.
- The approval gate and tab-system flow are unchanged (review-gated-edits decision).

### Tool schema documentation (`toolDefs`, tools.ts:107-165)

The `path` parameter descriptions for `read_file`/`edit_file`/`write_file` state the accepted forms: project-relative, absolute (including UNC and drive-letter forms) as long as it is under the project root, the currently active file (which may lie outside the root), or - with no folder open - an open tab's path. `list_files`' description already matches reality.

## Requirements

- **R1:** For every accepted input form, `resolveToolPath` returns an OS-native path string - never a synthetic POSIX form - that `std::fs` on the host platform can open.
- **R2:** The diagnostic's 10-path-form matrix resolves as follows (root `\\192.168.178.205\nextcloud\users\ruben\…\lr-rp`, active tab `C:\Users\ruben\Downloads\test.md`):
  - rows 1-4 → `\\192.168.178.205\nextcloud\users\ruben\…\lr-rp\<input path with \` separators>`
  - row 5 → native under-root reconstruction (same as row 7's target)
  - row 6 → native under-root reconstruction
  - row 7 → byte-identical to the input (equals root + suffix)
  - rows 8-9 → `C:\Users\ruben\Downloads\test.md` (the active tab's stored path) - accepted **only** while it is the active tab
  - row 10 (`active`) → treated as a project-relative file name (root + `\active`); no sentinel is added to the schemas
- **R3:** Policy semantics preserved: `..` escapes outside the root rejected; unrelated absolute paths rejected; other open tabs outside the root rejected while a root is open; rootless exact-or-suffix matching unchanged; comparison is case-insensitive iff the raw root is Windows-style.
- **R4:** `C:\Users\…` and `C:/Users/…` inputs produce identical outcomes (both accepted iff active/equal, both otherwise rejected with the same message).
- **R5:** `write_file`/`edit_file` report failure (error tool result with the reason) when the apply or the underlying `save_file` fails; "file created"/"file updated" only after a verified save; approval-gate flow unchanged.
- **R6:** Regression matrix in `src/__tests__/ai-tools.test.ts`: the R2 table, R3/R4 policy cases, drive-letter **and** POSIX roots (existing tests must stay green), rootless mode, and a write/edit tool-level test where a failing `applyEdit` yields an error result.
- **R7:** Tool schema `path` descriptions updated (design above); no sentinel documented.
- **R8:** No backend changes; no new files, commands, permissions, dependencies, dialogs, or CSS; `src-tauri` untouched. Verification: `npm test` and `cd src-tauri && cargo test` green.
- **R9:** Docs: `CHANGELOG.md` `[Unreleased]` → `Fixed` entry; a new decision record superseding the active-file record's "same `normalizePath` used elsewhere" clause (reachable set unchanged; comparison stays `normalizePath`, resolver returns OS-native); README verified (no wording change expected); component table unchanged.

## Non-goals

- `compile_typst` semantics (active-tab-keyed by design).
- Backend or IPC changes (workspace-arch decision).
- Root canonicalization at storage (verbatim-roots decision).
- Bypassing or loosening the edit approval gate (review-gated-edits decision).
- SMB session, share-name, or credential handling (H2/H3 refuted; an unreachable share now fails honestly).
- Rootless-mode matching changes.
- Mid-turn active-tab snapshot staleness (accepted, decision-recorded).
- New `src/paths.ts` module (insufficient content per the basename decision).

## Versioning

Bug fix → **patch**: `v0.19.0` → `v0.19.1` at close-out (canonical `src-tauri/tauri.conf.json` → `version`; sync `package.json` and `src-tauri/Cargo.toml`), per the AGENTS.md versioning policy.

## Manual verification checklist (Windows, after merge - for the user)

1. Reopen the `lr-rp` folder via the UNC path; ask the assistant to read `config/config-general.typ` - succeeds.
2. Read back a byte-identical UNC path from a `list_files` result - succeeds.
3. Open `C:\Users\ruben\Downloads\test.md` as the active tab and ask the assistant to read it - succeeds.
4. Ask the assistant to write and then read back a probe file - visible in `list_files` and on disk (Explorer); delete it afterwards.
5. Close the stale `tmp-klad-probe.txt` dirty tab if it survived in the restored session.
