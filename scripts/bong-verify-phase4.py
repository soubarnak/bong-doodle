#!/usr/bin/env python3
"""Stdlib JSON readiness reporter for Phase 4 calmer editor & handoff verification."""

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
        "panel_layout_default": ("tests/panelLayout.test.ts", "tests/i18n.test.ts"),
        "calmer_chrome": ("tests/calmerChrome.test.tsx",),
        "collapsible_sections": ("tests/collapsibleStyleSections.test.tsx",),
        "spacing_drag_handles": ("tests/spacingDragHandles.test.tsx",),
        "code_export": ("tests/codeExport.test.ts",),
        "copy_react_tailwind": ("tests/copyReactTailwind.test.tsx",),
    },
}

ALL_SUITES = tuple(SUITES.keys())


def run_suite_report(suite: str, repo_root: Path = REPO_ROOT) -> dict[str, object]:
    case_map = SUITES[suite]
    cases: dict[str, str] = {}
    env = {**os.environ, "BONG_VERIFY_INNER": "1"}

    for case_name, files in case_map.items():
        if not all((repo_root / rel).is_file() for rel in files):
            cases[case_name] = "fail"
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

    complete = bool(cases) and all(v == "pass" for v in cases.values())
    return {"complete": complete, "cases": cases}


def build_report(suite: str, repo_root: Path = REPO_ROOT) -> dict[str, object]:
    return run_suite_report(suite, repo_root)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="bong-verify-phase4.py",
        description="Emit readiness JSON for Phase 4 calmer editor & handoff verification suites.",
    )
    parser.add_argument("suite", choices=ALL_SUITES, help="Verification suite name")
    args = parser.parse_args(argv)
    json.dump(build_report(args.suite), sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
