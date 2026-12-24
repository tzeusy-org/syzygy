#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# ///
"""Run the single canonical governance battery declared in scripts/battery.json.

``scripts/battery.json`` is the single definition of the governance verification
battery (GT-4, ``syzygy-bpyt.2.4``). Both local runs (``PROJECT-STATUS.md``,
``npm run check:battery``) and hosted CI (``.github/workflows/governance-docs.yml``)
invoke this runner rather than duplicating command lists.

Usage:
    python3 scripts/run_battery.py                 # run all stages
    python3 scripts/run_battery.py --list          # list all stages & commands
    python3 scripts/run_battery.py --stage <name>  # run one stage only
    python3 scripts/run_battery.py -j 4            # parallel workers per stage (default 4)

Fixtures live in ``scripts/tests/test_run_battery.py``.

Each command executes with its own fresh ``TMPDIR``/``TMP``/``TEMP`` directory
(``syzygy-3efd.98``). A command that leaves an entry behind (other than Node's
``node-compile-cache``) fails with exit code 70, and the directory is cleaned up
regardless of outcome.
"""

from __future__ import annotations

import argparse
import concurrent.futures
from dataclasses import dataclass
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from syzygy_gov.battery import (  # noqa: E402
    SCHEMA_VERSION,
    BatteryCommand,
    BatteryStage,
    load_battery as _load_battery,
)

DEFAULT_MANIFEST = ROOT / "scripts/battery.json"

LEFT_BEHIND = 70
STALE_EXEMPTION = 71
ALLOWED_TMP_ENTRIES = frozenset({"node-compile-cache"})
KNOWN_LEAKS: dict[str, str] = {}


@dataclass(frozen=True)
class CommandResult:
    item: BatteryCommand
    returncode: int
    duration_s: float
    output: str


def load_battery(manifest_path: pathlib.Path = DEFAULT_MANIFEST) -> tuple[BatteryStage, ...]:
    """Parse and validate ``scripts/battery.json`` via ``syzygy_gov.battery``."""
    return _load_battery(manifest_path)


def run_one(
    item: BatteryCommand,
    *,
    cwd: pathlib.Path = ROOT,
    exempt: dict[str, str] | None = None,
) -> CommandResult:
    """Run one battery command in an isolated TMPDIR and return its exit code and duration."""
    if exempt is None:
        exempt = KNOWN_LEAKS
    env = dict(os.environ)
    tmp = tempfile.mkdtemp(prefix="battery-")
    env["TMPDIR"] = env["TMP"] = env["TEMP"] = tmp
    t0 = time.monotonic()
    try:
        proc = subprocess.run(
            item.command,
            shell=True,
            cwd=cwd,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        left = sorted(e for e in os.listdir(tmp) if e not in ALLOWED_TMP_ENTRIES)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    elapsed = time.monotonic() - t0

    code = proc.returncode
    output = proc.stdout
    if code == 0 and left and item.command not in exempt:
        code = LEFT_BEHIND
        output = (
            f"{output.rstrip()}\n" if output.strip() else ""
        ) + f"left {len(left)} temp entry behind: {', '.join(left[:5])}\n"
    elif code == 0 and not left and item.command in exempt:
        code = STALE_EXEMPTION
        output = (
            f"{output.rstrip()}\n" if output.strip() else ""
        ) + f"command no longer leaks temp entries (remove its exemption: {exempt[item.command]})\n"

    return CommandResult(item=item, returncode=code, duration_s=elapsed, output=output)


def _summary_line(output: str) -> str:
    """Return the last non-empty output line as a compact denominator/status glimpse."""
    for line in reversed(output.splitlines()):
        stripped = line.strip()
        if stripped:
            return stripped if len(stripped) <= 120 else stripped[:117] + "..."
    return "(no output)"


def run_battery(
    stages: tuple[BatteryStage, ...],
    *,
    cwd: pathlib.Path = ROOT,
    jobs: int = 4,
    stream=None,
) -> tuple[int, list[CommandResult]]:
    """Run ordered stages with ``::group::`` markers; return ``(exit_code, results)``."""
    out = stream if stream is not None else sys.stdout
    all_results: list[CommandResult] = []
    failures: list[CommandResult] = []
    t_start = time.monotonic()

    for stage in stages:
        print(f"::group::{stage.name} ({len(stage.commands)} commands)", file=out, flush=True)
        stage_t0 = time.monotonic()
        workers = max(1, min(jobs, len(stage.commands)))
        if workers == 1:
            stage_results = [run_one(cmd, cwd=cwd) for cmd in stage.commands]
        else:
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                stage_results = list(pool.map(lambda c: run_one(c, cwd=cwd), stage.commands))

        for res in stage_results:
            all_results.append(res)
            status = "ok  " if res.returncode == 0 else "FAIL"
            glimpse = _summary_line(res.output)
            print(
                f"{status} [{res.item.stage}] {res.item.name} "
                f"(exit={res.returncode}, {res.duration_s:.2f}s) — {res.item.command}",
                file=out,
                flush=True,
            )
            print(f"       output: {glimpse}", file=out, flush=True)
            if res.returncode != 0:
                failures.append(res)

        stage_elapsed = time.monotonic() - stage_t0
        stage_ok = sum(1 for r in stage_results if r.returncode == 0)
        print(
            f"stage {stage.name}: {stage_ok}/{len(stage_results)} ok ({stage_elapsed:.2f}s)",
            file=out,
            flush=True,
        )
        print("::endgroup::", file=out, flush=True)

    total_elapsed = time.monotonic() - t_start
    total = len(all_results)
    checks_total = sum(1 for r in all_results if r.item.kind == "check")
    orientation_total = total - checks_total
    passed = total - len(failures)
    print(
        f"battery: {passed} ok, {len(failures)} failed, {total} commands "
        f"({checks_total} checks, {orientation_total} orientation) "
        f"across {len(stages)} stages ({total_elapsed:.2f}s)",
        file=out,
        flush=True,
    )

    for fail in failures:
        print(
            f"\n--- FAIL [{fail.item.stage}] {fail.item.name} "
            f"(exit={fail.returncode}, {fail.duration_s:.2f}s): {fail.item.command} ---",
            file=out,
            flush=True,
        )
        print(fail.output.rstrip(), file=out, flush=True)

    if failures and all(fail.returncode in (-9, 137) for fail in failures):
        return 137, all_results  # the host ended them, which says nothing about the commit
    return (0 if not failures else 1), all_results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--manifest", type=pathlib.Path, default=DEFAULT_MANIFEST, help="Path to battery.json")
    parser.add_argument("--list", action="store_true", help="Print stages and commands without running them")
    parser.add_argument("--stage", action="append", default=[], help="Run only the named stage (repeatable)")
    parser.add_argument("-j", "--jobs", type=int, default=4, help="Parallel commands within each stage (default 4)")
    args = parser.parse_args(argv)

    try:
        stages = load_battery(args.manifest)
    except ValueError as exc:
        print(f"FAIL  {exc}", file=sys.stderr)
        return 1

    if args.stage:
        wanted = set(args.stage)
        known = {s.name for s in stages}
        unknown = sorted(wanted - known)
        if unknown:
            print(f"FAIL  unknown stage(s): {', '.join(unknown)} (known: {', '.join(sorted(known))})", file=sys.stderr)
            return 1
        stages = tuple(s for s in stages if s.name in wanted)

    if args.list:
        for stage in stages:
            print(f"[{stage.name}]")
            for cmd in stage.commands:
                print(f"  {cmd.name}: {cmd.command}")
        return 0

    rc, _results = run_battery(stages, cwd=ROOT, jobs=args.jobs)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
