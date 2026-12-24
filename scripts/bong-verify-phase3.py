#!/usr/bin/env python3
"""Stdlib JSON readiness reporter for Phase 3 style controls verification."""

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
        "inspect_style_props": ("tests/inspectStyleProps.test.ts",),
        "shadow_controls": ("tests/shadowControls.test.tsx",),
        "typography_spacing": ("tests/typographySpacingControls.test.tsx",),
        "effects_controls": ("tests/effectsControls.test.tsx",),
        "selection_colors": ("tests/selectionColors.test.tsx",),
        "panel_integration": ("tests/phase3ElementPanel.test.tsx", "tests/i18n.test.ts"),
    },
}

ALL_SUITES = tuple(SUITES.keys())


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


def build_report(suite: str, repo_root: Path = REPO_ROOT) -> dict[str, object]:
    return run_suite_report(suite, repo_root)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="bong-verify-phase3.py",
        description="Emit readiness JSON for Phase 3 style controls verification suites.",
    )
    parser.add_argument("suite", choices=ALL_SUITES, help="Verification suite name")
    args = parser.parse_args(argv)
    json.dump(build_report(args.suite), sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
