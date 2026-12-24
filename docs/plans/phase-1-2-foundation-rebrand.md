# bong-doodle Phase 1 & 2: Safe Foundation, Rebrand & Fatboy Quadlets

Setup: bun install --frozen-lockfile
Tests: bun run test --reporter=junit --outputFile={report} {files}
Checks: bun run lint && bun run typecheck

## Goal

Deliver a hardened, private-by-default, web-only `bong-doodle` fork of Doop ready for Fatboy deployment: persistent upload storage, closed sign-ups by default, strict production secret/encryption hygiene, non-root container + backup script, anti-clickjacking security headers, full `bong-doodle` rebrand using `bong-design` assets + AGPL-3.0 source notice (`https://github.com/Bongbetic/bong-doodle`), and `bong-doodle-*` Podman Quadlet templates.

## Sources

- docs/rules.md | current
- docs/context.md | current
- .context/DESIGN.md | current
- CLAUDE.md | current

## Readiness

```json
{
  "risk": "critical",
  "reason": "Touches authentication defaults (closed sign-up), production secret/encryption guards, security headers (OAuth consent clickjacking), and container privilege boundaries.",
  "checks": {
    "regression": {
      "command": "python3 scripts/bong-verify.py regression",
      "cases": {
        "rebrand_assets": ["AC-10", "AC-11", "AC-12"],
        "rebrand_copy": ["AC-13", "AC-14", "AC-15"],
        "quadlets": ["AC-16", "AC-17", "AC-18"]
      }
    },
    "integration": {
      "command": "python3 scripts/bong-verify.py integration",
      "cases": {
        "signup_and_secrets": ["AC-4", "AC-5", "AC-6"],
        "container_and_backup": ["AC-7", "AC-8", "AC-9"]
      }
    },
    "e2e": {
      "command": "python3 scripts/bong-verify.py e2e",
      "cases": {
        "app_shell_and_consent": ["AC-1", "AC-2", "AC-3", "AC-11", "AC-19"]
      }
    },
    "security": {
      "command": "python3 scripts/bong-verify.py security",
      "cases": {
        "headers_and_hardening": ["AC-1", "AC-2", "AC-4", "AC-5", "AC-7", "AC-17"]
      }
    },
    "performance": {
      "command": "python3 /home/dev/workspace/bong-doodle/scripts/bong-verify.py performance",
      "budgets": {
        "healthz_p95": {
          "direction": "max",
          "limit": 200,
          "unit": "ms",
          "regression_pct": 10
        }
      }
    }
  },
  "omit": {
    "release": "User explicitly chose to omit bong-release and deliver via branch/PR after full local verification with manual Fatboy cutover."
  }
}
```

## Architecture Review

- Reviewer: Gemini Neon (Low)
- Blocker: T2 (shared/instanceSettings.ts, AC-4) changing DEFAULT_INSTANCE_SETTINGS.emailPasswordSignup to false leaves server/db/schema.ts default(true) out of sync and breaks tests/harness.ts, tests/instanceSettings.server.test.ts, and tests/oidc.server.test.ts | Decision: Update DB default, test harness, and both tests in T2 (add server/db/schema.ts, tests/harness.ts, tests/instanceSettings.server.test.ts, and tests/oidc.server.test.ts to Touches)

## Tickets

### Ticket T1: Add security headers middleware and verification runner
- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:server/middleware/securityHeaders.ts, literal:server/app.ts, literal:tests/securityHeaders.test.ts, literal:scripts/bong-verify.py
- Method: tdd
- Verification: bun run test tests/securityHeaders.test.ts
- Review depth: deep (security)

**Scope**
- Add `server/middleware/securityHeaders.ts` wired early in `server/app.ts` setting `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'` (verifying sandboxed frame iframes using `srcdoc` continue working), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- Add `scripts/bong-verify.py` stdlib JSON reporter for readiness suites.

**Acceptance Criteria**
- [ ] AC-1: HTTP responses from `createApp` (including after `mountFallbacks` for SPA routes like `/oauth/consent`, as well as `/api/*`) include `X-Frame-Options: DENY` and `Content-Security-Policy` containing `frame-ancestors 'none'`.
- [ ] AC-2: HTTP responses include `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- [ ] AC-3: `python3 scripts/bong-verify.py` supports `regression`, `integration`, `e2e`, `security`, and `performance` subcommands emitting valid readiness JSON.

### Ticket T1b: Align bong-verify.py readiness JSON schema and tests
- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:scripts/bong-verify.py, literal:tests/securityHeaders.test.ts
- Method: check
- Verification: sh -c 'bun run test tests/securityHeaders.test.ts && python3 scripts/bong-verify.py performance'
- Review depth: light

**Scope**
- Align `scripts/bong-verify.py` on the plan branch with the exact `bong_readiness.py` JSON schemas (`{"complete", "cases"}` for `regression`, `integration`, `e2e`, `security`; `{"environment", "workload", "metrics"}` for `performance`) backed by real Vitest suites and `/healthz` p95 latency sampling.
- Update `tests/securityHeaders.test.ts` (`AC-3`) to verify the exact readiness JSON schemas without mutating tracked files.

**Acceptance Criteria**
- [ ] AC-19: `scripts/bong-verify.py` emits exact `{"complete", "cases"}` for `regression`/`integration`/`e2e`/`security` and exact `{"environment", "workload", "metrics"}` with >= 3 samples for `performance`, and `tests/securityHeaders.test.ts` verifies it.

### Ticket T2: Lock sign-ups by default and enforce production secret hygiene
- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:shared/instanceSettings.ts, literal:server/db/schema.ts, literal:server/productionGuards.ts, literal:server/env.ts, literal:docker-compose.yml, literal:tests/harness.ts, literal:tests/instanceSettings.server.test.ts, literal:tests/oidc.server.test.ts, literal:tests/signupLockAndSecrets.test.ts
- Method: tdd
- Verification: bun run test tests/signupLockAndSecrets.test.ts tests/instanceSettings.server.test.ts tests/oidc.server.test.ts
- Review depth: deep (security)

**Scope**
- Set `DEFAULT_INSTANCE_SETTINGS.emailPasswordSignup` to `false` (R3) and align `server/db/schema.ts` column default to `default(false)`.
- Update `tests/harness.ts` so test-user signup works when the default is closed (e.g., enabling signup in the test fixture/harness), and update `tests/instanceSettings.server.test.ts` and `tests/oidc.server.test.ts` to reflect the closed-by-default invariant.
- Add `server/productionGuards.ts` refusing production boot on known placeholder secrets (`change-me-please-not-for-production`, `doop-dev-secret-not-for-production`) and warning/enforcing `SECRETS_ENCRYPTION_KEYS` in production.
- Update `docker-compose.yml` to remove default weak secrets/DB password, pass `SECRETS_ENCRYPTION_KEYS` and `ADMIN_EMAILS`, and mount persistent `doop-data:/app/data` volume for uploads/fonts.

**Acceptance Criteria**
- [ ] AC-4: `DEFAULT_INSTANCE_SETTINGS.emailPasswordSignup` and `server/db/schema.ts` default are `false` so fresh instances start with password sign-up closed, and `tests/instanceSettings.server.test.ts` / `tests/oidc.server.test.ts` pass with the updated harness.
- [ ] AC-5: Production startup guard rejects placeholder `BETTER_AUTH_SECRET` values and flags missing `SECRETS_ENCRYPTION_KEYS` in production.
- [ ] AC-6: `docker-compose.yml` mounts a named persistent volume at `/app/data` and contains no hardcoded default `POSTGRES_PASSWORD` or `BETTER_AUTH_SECRET`.

### Ticket T3: Harden Dockerfile as non-root and add combined backup script
- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:Dockerfile, literal:scripts/backup-bong-doodle.sh, literal:tests/containerHardening.test.ts
- Method: check
- Verification: bun run test tests/containerHardening.test.ts
- Review depth: deep (security)

**Scope**
- Update `Dockerfile` to create/chown `/app/data` for the non-root `node` user and switch to `USER node` before `CMD`, keeping `CHROME_PATH=/usr/bin/chromium` and configurable `CHROME_NO_SANDBOX` (aligned with `deploy/quadlets/bong-doodle-app.container` documenting/setting `CHROME_NO_SANDBOX=1` when rootless Podman lacks userns sandbox support).
- Add `scripts/backup-bong-doodle.sh` to atomically dump Postgres and archive `/app/data` uploads together with a checksum manifest.

**Acceptance Criteria**
- [ ] AC-7: `Dockerfile` runs the runtime stage as non-root (`USER node`) with `/app/data` created and owned by `node:node`.
- [ ] AC-8: `scripts/backup-bong-doodle.sh` passes `bash -n`, supports dry-run/config via env vars, and backs up both Postgres (`pg_dump`) and `/app/data` into a single timestamped bundle.
- [ ] AC-9: `Dockerfile` preserves `HEALTHCHECK` against `/healthz` and `CMD ["node", "server/index.ts"]`.

### Ticket T4: Rebrand web icons, logo, metadata and AGPL-3.0 source notice
- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:index.html, literal:src/components/Logo.tsx, literal:src/components/BrandSourceLink.tsx, literal:src/components/AppRail.tsx, literal:src/pages/AuthPage.tsx, literal:src/lib/githubStar.ts, literal:src/lib/siteLinks.ts, literal:public/favicon.ico, literal:public/favicon.png, literal:public/apple-touch-icon.png, literal:public/logo.png, literal:tests/rebrandAssets.test.ts
- Method: tdd
- Verification: bun run test tests/rebrandAssets.test.ts
- Review depth: standard

**Scope**
- Copy Bongbetic web icons from `/home/dev/workspace/bong-design/assets/` into `public/` (R2): `favicon.ico` -> `public/favicon.ico`, `apple-touch-icon.png` -> `public/apple-touch-icon.png`, and `icon-dark-512.png` (copied/resized as appropriate) -> `public/favicon.png` and `public/logo.png`.
- Update `src/components/Logo.tsx` with the Bongbetic `b_glyph` mark while preserving `Logo` and `DoopMark` exports.
- Update `index.html` title/OG metadata to `bong-doodle` (preserving `localStorage.getItem('doop-theme')`).
- Add `src/components/BrandSourceLink.tsx` showing the AGPL-3.0 modified-version notice ("bong-doodle — modified from Doop, Dec 2026") linking to `https://github.com/Bongbetic/bong-doodle`, rendered in `AppRail` and `AuthPage`.
- Repoint `src/lib/githubStar.ts` and `src/lib/siteLinks.ts` away from upstream `doop.design` / `kgoedecke/doop`.

**Acceptance Criteria**
- [ ] AC-10: `index.html` title and OpenGraph tags identify the app as `bong-doodle` while preserving `localStorage.getItem('doop-theme')`.
- [ ] AC-11: `BrandSourceLink` renders a visible AGPL-3.0 modified-from-Doop notice with a link to `https://github.com/Bongbetic/bong-doodle` in the app shell and auth page.
- [ ] AC-12: `src/lib/githubStar.ts` and `src/lib/siteLinks.ts` contain no links to `doop.design` or `kgoedecke/doop`, and `public/` icons match `bong-design` brand assets.

### Ticket T5: Rebrand 4-locale UI strings, email copy, and MCP identity
- Labels: ticket, ready-for-agent
- Blocked by: T2, T4
- Touches: glob:src/lib/i18n/**, literal:server/env.ts, literal:server/mailer.ts, literal:server/auth.ts, literal:server/emailChange.ts, literal:server/mcp.ts, literal:tests/rebrandCopy.test.ts
- Method: tdd
- Verification: bun run test tests/rebrandCopy.test.ts
- Review depth: standard

**Scope**
- Update user-facing product name from "Doop" to "bong-doodle" across all 4 locales (`en`, `pt-BR`, `ru`, `zh-CN`), default `EMAIL_FROM` (`bong-doodle <no-reply@localhost>`), auth/email-change wording, and MCP server identity in `server/mcp.ts`.
- Keep all `data-doop`, `doop-use`, `DOOP_*` env vars, file names, and `LICENSE` untouched for upstream merge compatibility.

**Acceptance Criteria**
- [ ] AC-13: All four locale bundles (`en`, `pt-BR`, `ru`, `zh-CN`) display `bong-doodle` as the product name in shell/auth/home strings without renaming i18n keys.
- [ ] AC-14: `EMAIL_FROM` default and outbound auth/email-change messages identify `bong-doodle`, and `server/mcp.ts` identifies the MCP server as `bong-doodle`.
- [ ] AC-15 (keeps): Existing `DOOP_*` env var names, `data-doop`/`doop-use` markers, and `LICENSE` (AGPL-3.0) remain intact.

### Ticket T6: Add Fatboy `bong-doodle-*` Quadlet units and operator runbook
- Labels: ticket, ready-for-agent
- Blocked by: T2, T3
- Touches: glob:deploy/quadlets/**, literal:tests/quadlets.test.ts
- Method: check
- Verification: bun run test tests/quadlets.test.ts
- Review depth: standard

**Scope**
- Add the 6 Podman 5.2+ Quadlet files under `deploy/quadlets/` (`bong-doodle.network`, `bong-doodle-pg.volume`, `bong-doodle-data.volume`, `bong-doodle.build`, `bong-doodle-db.container`, `bong-doodle-app.container`) using placeholder `BETTER_AUTH_URL=https://doodle.example.com`, Podman `Secret=` entries, `PublishPort=127.0.0.1:4400:4400`, persistent `/app/data` volume, `StopTimeout=20`, and explicit `CHROME_NO_SANDBOX` configuration (commented/set for rootless Podman compatibility matching T3).
- Add `deploy/quadlets/README.md` with human-owned Fatboy cutover steps (lingering, reverse-proxy WebSockets, SMTP + `ADMIN_EMAILS`, off-server key backup, single-replica constraint, Chromium sandbox note, pre-upgrade backup).

**Acceptance Criteria**
- [ ] AC-16: All 6 `deploy/quadlets/bong-doodle*` unit files exist and reference consistent network (`bong-doodle.network`), volumes (`bong-doodle-pg.volume`, `bong-doodle-data.volume`), and build image (`bong-doodle.build`).
- [ ] AC-17: `bong-doodle-app.container` binds only to `127.0.0.1:4400:4400`, uses Podman `Secret=` for all credentials (no inline secrets), uses a placeholder `BETTER_AUTH_URL`, and mounts `bong-doodle-data.volume:/app/data`.
- [ ] AC-18: `deploy/quadlets/README.md` documents the human-owned Fatboy setup steps (Podman 5.2+, `loginctl enable-linger`, reverse-proxy WebSocket support, off-server `SECRETS_ENCRYPTION_KEYS` backup, single-instance limit, and `scripts/backup-bong-doodle.sh`).
