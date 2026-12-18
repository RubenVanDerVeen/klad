# AI agent loop caps: 12 tool rounds, 50-message sent window

- Date: 2026-12-18
- Status: active
- Source: docs/artifacts/features/ai-assistant/2026-12-18-ai-assistant-design.md

## Choice

`runAgentTurn` (`src/ai/agent.ts`) stops after 12 tool rounds (an error bubble names the cap), sends at most the last 50 messages per request, and trims the sent window so it starts on a user message. Abort (Stop button) ends the turn as "stopped", not an error, keeping partial assistant text.

## Alternatives rejected

- Uncapped rounds: a model that keeps calling tools spins and burns tokens; the cap is the cheap guard.
- Whole-history sends: unbounded growth against provider context windows; the trim keeps the payload shape stable and provider-agnostic.

## Revisit when

Real usage shows the caps are too tight for legitimate multi-file work (raise them) or turns reliably finish far below them (lower them).
