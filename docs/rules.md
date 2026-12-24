# Project Rules

Project-specific constraints. Precedence is defined in [`AGENTS.md`](../AGENTS.md).

## 1. Project Overview & End-to-End Journeys

Multiplayer design canvas for humans and AI agents (based on `doop`, rebranding to bongbetic using logo and branding from the `bong-design` repository). People edit HTML frames on shareable canvases (`/c/<id>`); AI agents edit via the built-in MCP server with live WebSocket updates. Signups must be locked down.

## 2. Tech Stack & Pinned Versions

See [`.context/TECHSTACK.md`](../.context/TECHSTACK.md) (Node 26 LTS, Bun 1.4.5, TypeScript 7.0 native check, Express 5.3, React 19.3, Vite 8.4, Tailwind 4.3, Drizzle ORM 0.45 + Postgres 16 / PGlite 0.6, `better-auth` 1.7, Vitest 5, oxlint + oxfmt + knip).

## 3. Architecture & Boundaries

Enforced by `boundaries/layers` in `.oxlintrc.json` (see [`.context/CODESTYLE.md`](../.context/CODESTYLE.md#layer-boundaries)):

- `shared/` imports only `shared/` and packages.
- `src/` imports nothing from `server/` or `generated/`, and only `import type` from `actors/`.
- `actors/` imports only `actors/`, `shared/`, and packages.
- `server/` imports nothing from `src/`, and only `import type` from `actors/`.
- Core must work without the optional `addons/` checkout (see [`CLAUDE.md`](../CLAUDE.md#optional-add-ons)).

## 4. Layout

See [`CLAUDE.md`](../CLAUDE.md#project-layout) for the full directory map. Existing design system lives in [`.context/DESIGN.md`](../.context/DESIGN.md).

## 5. Environment Contract

See [`.env.example`](../.env.example) and `server/env.ts` (never commit values or secrets).

- Dev start: `bun run dev` (zero-config embedded PGlite; web on `http://localhost:4300`, API on `4400`).
- Separate worktree ports: `PORT=4401 VITE_PORT=4301 bun run dev` (distinct data dir per server).
- Seed / setup: `bun install`, `bun run setup` in new worktrees (`bun run teardown` before removal).

## 6. Conventions

See [`.context/CODESTYLE.md`](../.context/CODESTYLE.md):

- Formatting: `oxfmt` (`semi: false`, `singleQuote: true`, width `120`, `trailingComma: all`).
- Linting: `bun run lint` (`oxlint --type-aware --deny-warnings .`), `bun run format:check`, `bun run doc-lint`, `bun run knip`.
- Typecheck: `bun run typecheck`.
- Commits: Conventional Commits (`commitlint`); PR titles are linted in CI.
- Required tests: `bun run test` (Vitest; never `bun test`); actor tests via `bun run actors:check && bun run test:actors`.

## 7. Domain Invariants

See [`.context/TECHSTACK.md`](../.context/TECHSTACK.md#4-server-rules-that-bite) for canvas write boundaries, frame HTML loading, asset storage, and i18n rules.

## 8. Orchestration & Human-in-the-Loop Boundaries

Ask a person before pushing, deleting data, spending money, using credentials/secrets, DNS, billing, or production cutovers.

## 9. Rules

One rule per line: `- R<n> [must|should] <rule text> | applies: <glob>[, <glob>]`.
`applies` is optional (none = every ticket). Workers and reviewers read these rules; nothing runs them. Only the user changes this file; agents propose, the user decides.

- R1 [must] Use a Tailscale tunnel to present prototypes
- R2 [must] Use the bongbetic logo and branding from the `bong-design` repository when rebranding the application
- R3 [must] Keep signups locked (do not allow open public registration)
- R4 [must] Use the existing `.context/DESIGN.md` as the UI design contract rather than creating `docs/design.md`
- R5 [must] Use the MCP browsers (`crawl4ai` and `steel-browser`) for all browsing work
