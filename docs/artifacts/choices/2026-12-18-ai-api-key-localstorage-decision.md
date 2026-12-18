# AI API key storage: plaintext in localStorage settings

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

The provider API key is a plain string field in the existing `Settings.ai` object (localStorage), parsed and clamped like every other Klad setting (trimmed, max 400 chars). The README documents the trade-off for the user.

## Alternatives rejected

- OS keychain via a Rust command: breaks the frontend-only design (2026-12-18-ai-frontend-fetch-no-backend) and adds a dependency and permission surface; Klad is a local single-user app where every other setting is already plaintext localStorage.
- Session-only key (re-enter on launch): no security gain in this threat model, only friction.

## Revisit when

Klad grows multi-user or remote profiles, or an OS keychain becomes available without a backend surface; then storage moves and this record is superseded.
