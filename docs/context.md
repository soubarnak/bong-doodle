# Living Project Context

Keep this file under ~100 lines. Read before starting work; update when architecture, active focus, or decisions change; prune closed-spec clutter.

## Active Focus

- Parent spec: none
- Active tickets: none
- Current milestone / goal: `bong-doodle` Phases 1–5 (foundation & rebrand, style controls, calmer editor & handoff, speed) are implemented and merged into `main`. Pending: manual Fatboy cutover (`deploy/quadlets/README.md`) and Chromium-host browser checks (`bench:canvas`, `tests/fitSelection.browser.test.ts`).

## Architecture Snapshot

Full context starts at [`.context/INDEX.md`](../.context/INDEX.md) and [`CLAUDE.md`](../CLAUDE.md).

- `src/` — React 19 + Vite 8 + Tailwind 4 frontend (`src/components/ui/` shadcn primitives, `src/pages/`, `src/hooks/`, `src/lib/`, `src/frame-runtime/` sandboxed iframe IIFE).
- `server/` — Express 5 backend (Node 26 type-stripping, no build step), WebSocket rooms (`ws`), MCP server, `better-auth`, Drizzle ORM (`server/db/`).
- `shared/` — Pure code shared across browser, server, and actors (no imports outside `shared/` and packages).
- `actors/` — Optional Durable Actors runtime (`durable-actors`, SQLite) with generated client in `generated/actors/`.
- `desktop/`, `ios/`, `android/`, `cli/`, `vscode-extension/`, `chrome-extension/`, `claude-extension/`, `chatgpt-plugin/`, `cursor-plugin/` — Companion clients and agent integrations.
- `tests/` — Vitest 5 suite (`*.server.test.ts`, `*.browser.test.ts`, `*.chrome.test.ts`, `*.fast.test.ts`, unit tests).
- Design contract: [`.context/DESIGN.md`](../.context/DESIGN.md) (authoritative; no separate `docs/design.md`).

## Decision Log (ADRs)

- 2026-12-24: Keep existing `.context/DESIGN.md` instead of creating `docs/design.md`. Reason: Repo already maintains an active design system and tokens in `.context/DESIGN.md`. Rejected: Adding a duplicate `docs/design.md` template.

## Known Gotchas

- `bun run test` runs Vitest; do not use `bun test`.
- `process.env` is banned in `server/` outside `server/env.ts`.
- Never run a second server against the same `data/pg` directory.
