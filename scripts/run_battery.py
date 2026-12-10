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
    python3 scripts/run_battery.py --selftest      # run schema, failure & tmpdir fixtures

Each command executes with its own fresh ``TMPDIR``/``TMP``/``TEMP`` directory
(``syzygy-3efd.98``). A command that leaves an entry behind (other than Node's
``node-compile-cache``) fails with exit code 70, and the directory is cleaned up
regardless of outcome.
"""

from __future__ import annotations

import argparse
import concurrent.futures
from dataclasses import dataclass
import json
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

from syzygy_gov.selftest import ExpectRunner, refused  # noqa: E402

SCHEMA_VERSION = "syzygy-governance-battery/1"
DEFAULT_MANIFEST = ROOT / "scripts/battery.json"

LEFT_BEHIND = 70
STALE_EXEMPTION = 71
ALLOWED_TMP_ENTRIES = frozenset({"node-compile-cache"})
KNOWN_LEAKS: dict[str, str] = {}


@dataclass(frozen=True)
class BatteryCommand:
    stage: str
    name: str
    command: str
    kind: str = "check"


@dataclass(frozen=True)
class BatteryStage:
    name: str
    description: str
    commands: tuple[BatteryCommand, ...]


@dataclass(frozen=True)
class CommandResult:
    item: BatteryCommand
    returncode: int
    duration_s: float
    output: str


def load_battery(manifest_path: pathlib.Path = DEFAULT_MANIFEST) -> tuple[BatteryStage, ...]:
    """Parse and validate ``scripts/battery.json``; fail closed on any schema error."""
    if not manifest_path.is_file():
        raise ValueError(f"battery manifest absent: {manifest_path}")
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"battery manifest unreadable ({manifest_path}): {exc}") from exc

    if not isinstance(data, dict) or data.get("schema") != SCHEMA_VERSION:
        raise ValueError(
            f"battery manifest schema mismatch: expected {SCHEMA_VERSION!r}, "
            f"got {data.get('schema') if isinstance(data, dict) else type(data).__name__!r}"
        )

    raw_stages = data.get("stages")
    if not isinstance(raw_stages, list) or not raw_stages:
        raise ValueError("battery manifest must declare at least one stage")

    seen_stages: set[str] = set()
    seen_commands: set[str] = set()
    stages: list[BatteryStage] = []

    for idx, raw_stage in enumerate(raw_stages):
        if not isinstance(raw_stage, dict):
            raise ValueError(f"stage[{idx}] must be a JSON object")
        sname = raw_stage.get("name")
        if not isinstance(sname, str) or not sname.strip():
            raise ValueError(f"stage[{idx}] missing non-empty name")
        if sname in seen_stages:
            raise ValueError(f"duplicate stage name: {sname!r}")
        seen_stages.add(sname)

        sdesc = str(raw_stage.get("description") or "").strip()
        raw_cmds = raw_stage.get("commands")
        if not isinstance(raw_cmds, list) or not raw_cmds:
            raise ValueError(f"stage {sname!r} must declare at least one command")

        cmds: list[BatteryCommand] = []
        for cidx, raw_cmd in enumerate(raw_cmds):
            if not isinstance(raw_cmd, dict):
                raise ValueError(f"stage {sname!r} command[{cidx}] must be a JSON object")
            cname = raw_cmd.get("name")
            ccmd = raw_cmd.get("command")
            ckind = raw_cmd.get("kind", "check")
            if not isinstance(cname, str) or not cname.strip():
                raise ValueError(f"stage {sname!r} command[{cidx}] missing non-empty name")
            if cname in seen_commands:
                raise ValueError(f"duplicate command name: {cname!r}")
            if not isinstance(ccmd, str) or not ccmd.strip():
                raise ValueError(f"command {cname!r} missing non-empty command string")
            if ckind not in ("check", "orientation"):
                raise ValueError(f"command {cname!r} has invalid kind {ckind!r}")
            seen_commands.add(cname)
            cmds.append(BatteryCommand(stage=sname, name=cname, command=ccmd.strip(), kind=ckind))

        stages.append(BatteryStage(name=sname, description=sdesc, commands=tuple(cmds)))

    return tuple(stages)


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

    return (0 if not failures else 1), all_results


def selftest() -> int:
    """Exercise manifest schema validation, stage output, Rule-6 failure, and TMPDIR isolation."""
    runner = ExpectRunner()

    # 1. Real repository manifest loads cleanly.
    real_stages = load_battery(DEFAULT_MANIFEST)
    real_cmds = [c for s in real_stages for c in s.commands]
    runner.expect(
        "committed scripts/battery.json loads cleanly",
        len(real_stages) >= 3 and len(real_cmds) >= 30,
        f"{len(real_cmds)} commands across {len(real_stages)} stages",
    )

    with tempfile.TemporaryDirectory(prefix="run-battery-selftest-") as td:
        tmp = pathlib.Path(td)

        # 2. Schema validation rejects bad manifests.
        bad_cases = [
            ("wrong schema", {"schema": "wrong/0", "stages": [{"name": "s", "commands": [{"name": "a", "command": "true"}]}]}),
            ("empty stages", {"schema": SCHEMA_VERSION, "stages": []}),
            ("empty commands", {"schema": SCHEMA_VERSION, "stages": [{"name": "s", "commands": []}]}),
            (
                "duplicate command name",
                {
                    "schema": SCHEMA_VERSION,
                    "stages": [{"name": "s", "commands": [{"name": "dup", "command": "true"}, {"name": "dup", "command": "true"}]}],
                },
            ),
            ("blank command", {"schema": SCHEMA_VERSION, "stages": [{"name": "s", "commands": [{"name": "a", "command": "   "}]}]}),
        ]
        for label, payload in bad_cases:
            p = tmp / f"{label.replace(' ', '_')}.json"
            p.write_text(json.dumps(payload), encoding="utf-8")
            err = refused(lambda path=p: load_battery(path), ValueError)
            runner.expect(f"schema rejects {label}", err is not None, err)

        # 3. Clean synthetic multi-stage manifest passes and emits ::group::, stage, name, exit, duration.
        ok_manifest = tmp / "ok.json"
        ok_manifest.write_text(
            json.dumps({
                "schema": SCHEMA_VERSION,
                "stages": [
                    {"name": "stage-one", "commands": [{"name": "cmd-pass", "command": "echo 'examined 3, 0 findings'"}]},
                    {"name": "stage-two", "commands": [{"name": "cmd-orient", "command": "echo 'tag-1'", "kind": "orientation"}]},
                ],
            }),
            encoding="utf-8",
        )
        import io
        buf = io.StringIO()
        rc, results = run_battery(load_battery(ok_manifest), cwd=tmp, jobs=2, stream=buf)
        text = buf.getvalue()
        runner.expect(
            "clean synthetic battery passes with ::group::, stage, exit, duration, denominator",
            rc == 0
            and "::group::stage-one" in text
            and "::endgroup::" in text
            and "[stage-one] cmd-pass (exit=0," in text
            and "examined 3, 0 findings" in text
            and "battery: 2 ok, 0 failed, 2 commands (1 checks, 1 orientation) across 2 stages" in text
            and len(results) == 2,
            f"rc={rc}, len={len(results)}",
        )

        # 4. Rule-6 mutant: breaking one command fails the entire battery run.
        fail_manifest = tmp / "fail.json"
        fail_manifest.write_text(
            json.dumps({
                "schema": SCHEMA_VERSION,
                "stages": [
                    {
                        "name": "stage-one",
                        "commands": [
                            {"name": "cmd-pass", "command": "echo ok"},
                            {"name": "cmd-broken", "command": "echo 'broken check'; exit 3"},
                        ],
                    },
                ],
            }),
            encoding="utf-8",
        )
        fbuf = io.StringIO()
        frc, _fres = run_battery(load_battery(fail_manifest), cwd=tmp, jobs=2, stream=fbuf)
        ftext = fbuf.getvalue()
        runner.expect(
            "Rule-6 broken command fails run with non-zero exit and prints failing output",
            frc == 1
            and "FAIL [stage-one] cmd-broken (exit=3," in ftext
            and "broken check" in ftext
            and "battery: 1 ok, 1 failed, 2 commands" in ftext,
            f"rc={frc}",
        )

        # 5. Per-command TMPDIR leak guard preserved (syzygy-3efd.98).
        clean_tmp = run_one(BatteryCommand("t", "clean-tmp", 'test "$TMPDIR" = "$TMP" && test "$TMPDIR" = "$TEMP"'), cwd=tmp)
        runner.expect("isolated TMPDIR/TMP/TEMP passes cleanly", clean_tmp.returncode == 0, f"exit={clean_tmp.returncode}")

        leak_res = run_one(BatteryCommand("t", "leak-tmp", 'mktemp -d >/dev/null'), cwd=tmp)
        runner.expect(
            "temp entry left behind fails with exit 70",
            leak_res.returncode == LEFT_BEHIND and "left 1 temp entry behind" in leak_res.output,
            f"exit={leak_res.returncode}",
        )

        cache_res = run_one(BatteryCommand("t", "node-cache", 'mkdir "$TMPDIR/node-compile-cache"'), cwd=tmp)
        runner.expect("node-compile-cache entry is allowed", cache_res.returncode == 0, f"exit={cache_res.returncode}")

        stale_res = run_one(
            BatteryCommand("t", "stale-exempt", "true"),
            cwd=tmp,
            exempt={"true": "fixture"},
        )
        runner.expect(
            "stale temp-leak exemption fails with exit 71",
            stale_res.returncode == STALE_EXEMPTION and "remove its exemption" in stale_res.output,
            f"exit={stale_res.returncode}",
        )

    print(f"selftest: {runner.total - runner.failed}/{runner.total} passed")
    return 0 if runner.failed == 0 else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--manifest", type=pathlib.Path, default=DEFAULT_MANIFEST, help="Path to battery.json")
    parser.add_argument("--list", action="store_true", help="Print stages and commands without running them")
    parser.add_argument("--stage", action="append", default=[], help="Run only the named stage (repeatable)")
    parser.add_argument("-j", "--jobs", type=int, default=4, help="Parallel commands within each stage (default 4)")
    parser.add_argument("--selftest", action="store_true", help="Run runner & manifest fixtures")
    args = parser.parse_args(argv)

    if args.selftest:
        return selftest()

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
