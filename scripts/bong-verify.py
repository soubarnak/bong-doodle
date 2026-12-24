#!/usr/bin/env python3
"""Stdlib JSON readiness reporter for bong-doodle verification suites."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent

SUITES: dict[str, dict[str, tuple[str, ...]]] = {
    "regression": {
        "rebrand_assets": ("tests/rebrandAssets.test.ts",),
        "rebrand_copy": ("tests/rebrandCopy.test.ts",),
        "quadlets": ("tests/quadlets.test.ts",),
    },
    "integration": {
        "signup_and_secrets": (
            "tests/signupLockAndSecrets.test.ts",
            "tests/instanceSettings.server.test.ts",
            "tests/oidc.server.test.ts",
        ),
        "container_and_backup": ("tests/containerHardening.test.ts",),
    },
    "e2e": {
        "app_shell_and_consent": (
            "tests/securityHeaders.test.ts",
            "tests/rebrandAssets.test.ts",
        ),
    },
    "security": {
        "headers_and_hardening": (
            "tests/securityHeaders.test.ts",
            "tests/signupLockAndSecrets.test.ts",
            "tests/containerHardening.test.ts",
            "tests/quadlets.test.ts",
        ),
    },
}

ALL_SUITES = (*SUITES.keys(), "performance")

PERF_ENVIRONMENT = "local-node"
PERF_WORKLOAD = "healthz-v1"
PERF_SCRIPT = r"""
import { performance } from 'node:perf_hooks'
import { createApp } from './server/app.ts'

const app = createApp((_req, _res, next) => next())
const server = await new Promise((resolve, reject) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s))
  s.once('error', reject)
})

const address = server.address()
if (!address || typeof address === 'string') {
  server.close()
  throw new Error('Failed to bind ephemeral port')
}
const url = `http://127.0.0.1:${address.port}/healthz`

try {
  // Warm up once before measuring.
  const warm = await fetch(url)
  await warm.text()

  const samples = []
  for (let round = 0; round < 5; round++) {
    const durations = []
    for (let i = 0; i < 10; i++) {
      const start = performance.now()
      const res = await fetch(url)
      await res.text()
      if (!res.ok) throw new Error(`/healthz returned ${res.status}`)
      durations.push(performance.now() - start)
    }
    durations.sort((a, b) => a - b)
    const idx = Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)
    samples.push(Number(durations[idx].toFixed(3)))
  }
  process.stdout.write(JSON.stringify(samples))
} finally {
  await new Promise((resolve) => server.close(resolve))
}
"""


def run_suite_report(suite: str, repo_root: Path = REPO_ROOT) -> dict[str, object]:
    case_map = SUITES[suite]
    cases: dict[str, str] = {}
    complete = True
    env = {**os.environ, "BONG_VERIFY_INNER": "1"}

    for case_name, files in case_map.items():
        if not all((repo_root / rel).is_file() for rel in files):
            cases[case_name] = "fail"
            complete = False
            continue

        proc = subprocess.run(
            ["bun", "run", "test", *files],
            cwd=repo_root,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        cases[case_name] = "pass" if proc.returncode == 0 else "fail"

    return {"complete": complete, "cases": cases}


def run_performance_report(repo_root: Path = REPO_ROOT) -> dict[str, object]:
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", PERF_SCRIPT],
        cwd=repo_root,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"performance probe failed ({proc.returncode}): {proc.stderr.strip()}")
    samples = json.loads(proc.stdout)
    return {
        "environment": PERF_ENVIRONMENT,
        "workload": PERF_WORKLOAD,
        "metrics": {"healthz_p95": samples},
    }


def build_report(suite: str, repo_root: Path = REPO_ROOT) -> dict[str, object]:
    if suite == "performance":
        return run_performance_report(repo_root)
    return run_suite_report(suite, repo_root)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="bong-verify.py",
        description="Emit readiness JSON for verification suites.",
    )
    parser.add_argument("suite", choices=ALL_SUITES, help="Verification suite name")
    args = parser.parse_args(argv)
    json.dump(build_report(args.suite), sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
