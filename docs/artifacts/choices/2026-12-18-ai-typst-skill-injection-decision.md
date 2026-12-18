# AI Typst skill: built-in, injected only for Typst contexts

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

`TYPST_SKILL` (`src/ai/typstskill.ts`, a curated constant: Typst 0.15 essentials plus Klad specifics) is appended to the system prompt, and the `compile_typst` tool is declared, only when the context is Typst: an open `.typ`/`.typst` tab, or a `.typ` file found by the `list_files` walk under the root (`detectTypst` in `src/ai/tools.ts`, computed per send). The skill text tells the model to verify edits with `compile_typst`.

## Alternatives rejected

- Always-on injection: wastes context on non-Typst notes and invites the model to "compile-verify" Markdown.
- User-editable or per-workspace skills: explicit out-of-scope (YAGNI) in the spec.

## Revisit when

Users ask for custom skills (the injection point stays; the text source changes), or a Typst upgrade drifts far enough that the constant misleads the model.
