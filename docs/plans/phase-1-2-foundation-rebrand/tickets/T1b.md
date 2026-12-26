# [T1b] Align bong-verify.py readiness JSON schema and tests

Status: done (candidate 057bada76044e6dcd0a50862cedc0fd17197bb08)
Parent: #8
[Parent spec](../../phase-1-2-foundation-rebrand.md)
Blocked by: none
Touches: literal:scripts/bong-verify.py, literal:tests/securityHeaders.test.ts

- Method: check
- Verification: sh -c 'bun run test tests/securityHeaders.test.ts && python3 scripts/bong-verify.py performance'
- Review depth: light

**Scope**

- Align `scripts/bong-verify.py` on the plan branch with the exact `bong_readiness.py` JSON schemas (`{"complete", "cases"}` for `regression`, `integration`, `e2e`, `security`; `{"environment", "workload", "metrics"}` for `performance`) backed by real Vitest suites and `/healthz` p95 latency sampling.
- Update `tests/securityHeaders.test.ts` (`AC-3`) to verify the exact readiness JSON schemas without mutating tracked files.

**Acceptance Criteria**

- [ ] AC-19: `scripts/bong-verify.py` emits exact `{"complete", "cases"}` for `regression`/`integration`/`e2e`/`security` and exact `{"environment", "workload", "metrics"}` with >= 3 samples for `performance`, and `tests/securityHeaders.test.ts` verifies it.
