"""Canonical battery parity and N6 boundary register checks: CG-26, CG-28."""

from __future__ import annotations

import json
from pathlib import Path
import re

from syzygy_gov.battery import (
    SCHEMA_VERSION as BATTERY_SCHEMA,
    normalize_command as _normalize_battery_cmd,
    parse_battery_text as _parse_battery_text,
)

from governance_checks.common import Cap, get_root, load_sibling, read
from governance_checks.registry import check


# --------------------------------------------------------------- CG-26

BATTERY_STATUS_FILE = "PROJECT-STATUS.md"
BATTERY_WORKFLOW_FILE = ".github/workflows/governance-docs.yml"
BATTERY_MANIFEST_FILE = "scripts/battery.json"
BATTERY_RUNNER_CMD = "python3 scripts/run_battery.py"
BATTERY_HEADING = "## How to verify this page"

_YAML_RUN_RE = re.compile(r"^([ \t]*)(?:-[ \t]+)?run:[ \t]*(.*?)[ \t]*$")
_YAML_BLOCK_SCALAR_RE = re.compile(r"^[|>][+-]?\d*$|^[|>]\d*[+-]?$")
_FENCE_OPEN_RE = re.compile(r"^ {0,3}(`{3,}|~{3,})([^\n]*)$")


def _status_fenced_commands(section_text):
    """Extract normalized non-comment lines from ALL fenced code blocks in a section."""
    lines = section_text.splitlines()
    block_count = 0
    commands = []
    fence = None
    for raw in lines:
        m = _FENCE_OPEN_RE.match(raw)
        if fence is None:
            if m and (m.group(1)[0] == "~" or "`" not in m.group(2)):
                fence = m.group(1)
                block_count += 1
            continue
        if (m and m.group(1)[0] == fence[0]
                and len(m.group(1)) >= len(fence)
                and not m.group(2).strip()):
            fence = None
            continue
        cleaned = raw.split("#")[0].strip()
        if cleaned:
            commands.append(_normalize_battery_cmd(cleaned))
    return block_count, commands


def _workflow_run_commands(wf_text):
    """Extract normalized shell commands from single-line and multi-line YAML `run:` steps."""
    lines = wf_text.splitlines()
    commands = []
    i = 0
    while i < len(lines):
        m = _YAML_RUN_RE.match(lines[i])
        if not m:
            i += 1
            continue
        base_indent = len(m.group(1).expandtabs(2))
        val = m.group(2).strip()
        header_token = val.split("#")[0].strip()
        if _YAML_BLOCK_SCALAR_RE.match(header_token):
            i += 1
            block_indent = None
            while i < len(lines):
                raw = lines[i]
                if not raw.strip():
                    i += 1
                    continue
                cur_indent = len(raw) - len(raw.lstrip(" \t"))
                if block_indent is None:
                    if cur_indent <= base_indent:
                        break
                    block_indent = cur_indent
                elif cur_indent < block_indent:
                    break
                cleaned = raw.strip().split("#")[0].strip()
                if cleaned:
                    commands.append(_normalize_battery_cmd(cleaned))
                i += 1
        else:
            if val:
                commands.append(_normalize_battery_cmd(val))
            i += 1
    return commands


def cg26_battery_parity(res, status=None, workflow=None, manifest=None):
    """Single canonical battery contract (GT-4, `syzygy-bpyt.2.4`)."""
    label = "CG-26  single canonical battery wired in status page and workflow"
    status_text = status if status is not None else read(BATTERY_STATUS_FILE)
    wf_text = workflow if workflow is not None else read(BATTERY_WORKFLOW_FILE)
    man_text = manifest if manifest is not None else read(BATTERY_MANIFEST_FILE)
    if not status_text or not wf_text or not man_text:
        res.add("WARN", label, 0, 0, "file",
                note="one of PROJECT-STATUS.md, governance-docs.yml or "
                     "scripts/battery.json is unreadable — parity is Unknown")
        return

    stages, findings = _parse_battery_text(man_text, source=BATTERY_MANIFEST_FILE)
    stage_count = len(stages)
    manifest_cmds = [cmd.command for st in stages for cmd in st.commands]

    m_sec = re.search(
        re.escape(BATTERY_HEADING) + r"\n(.*?)(?=\n## |\Z)",
        status_text,
        re.S,
    )
    if not m_sec:
        findings.append(
            f"{BATTERY_STATUS_FILE} — missing section `{BATTERY_HEADING}`"
        )
    else:
        section_text = m_sec.group(1)
        block_count, pub_lines = _status_fenced_commands(section_text)
        if block_count == 0:
            findings.append(
                f"{BATTERY_STATUS_FILE} — no fenced code block under `{BATTERY_HEADING}`"
            )
        if BATTERY_RUNNER_CMD not in pub_lines:
            findings.append(
                f"{BATTERY_STATUS_FILE} — `{BATTERY_HEADING}` must invoke "
                f"`{BATTERY_RUNNER_CMD}`"
            )
        if BATTERY_MANIFEST_FILE not in section_text:
            findings.append(
                f"{BATTERY_STATUS_FILE} — `{BATTERY_HEADING}` must link or name "
                f"`{BATTERY_MANIFEST_FILE}`"
            )
        for cmd in manifest_cmds:
            if cmd != BATTERY_RUNNER_CMD and cmd in pub_lines:
                findings.append(
                    f"{BATTERY_STATUS_FILE} — duplicates battery command `{cmd}` "
                    f"instead of delegating to `{BATTERY_RUNNER_CMD}`"
                )

    hosted_runs = _workflow_run_commands(wf_text)
    if BATTERY_RUNNER_CMD not in hosted_runs:
        findings.append(
            f"{BATTERY_WORKFLOW_FILE} — must run `{BATTERY_RUNNER_CMD}`"
        )
    if not re.search(r"^\s*fetch-depth:\s*0\s*$", wf_text, re.M):
        findings.append(
            f"{BATTERY_WORKFLOW_FILE} — checkout must keep `fetch-depth: 0` "
            f"(D10 anchor and history checks need full history)"
        )
    for cmd in manifest_cmds:
        if cmd != BATTERY_RUNNER_CMD and cmd in hosted_runs:
            findings.append(
                f"{BATTERY_WORKFLOW_FILE} — duplicates battery command `{cmd}` "
                f"instead of delegating to `{BATTERY_RUNNER_CMD}`"
            )

    examined = len(manifest_cmds)
    note = (
        f"{len(manifest_cmds)} commands across {stage_count} stages in "
        f"{BATTERY_MANIFEST_FILE}; single runner wired in "
        f"{BATTERY_STATUS_FILE} and {BATTERY_WORKFLOW_FILE}"
    )
    res.add("FAIL" if findings else "OK", label, examined, len(findings),
            "command", note=note, details=findings)


def _cg26_fixtures():
    cases = []
    man_ok = json.dumps({
        "schema": BATTERY_SCHEMA,
        "stages": [
            {
                "name": "core",
                "commands": [
                    {"name": "a", "command": "python3 scripts/a.py"},
                    {"name": "b", "command": "python3 scripts/b.py --check"},
                ],
            },
        ],
    })
    st_ok = (
        f"# S\n\n{BATTERY_HEADING}\n\n"
        f"See `{BATTERY_MANIFEST_FILE}`.\n\n"
        f"```sh\n{BATTERY_RUNNER_CMD}\n```\n"
    )
    wf_ok = (
        "jobs:\n  checks:\n    steps:\n"
        "      - uses: actions/checkout@v4\n"
        "        with:\n"
        "          fetch-depth: 0\n"
        "      - name: run battery\n"
        f"        run: {BATTERY_RUNNER_CMD}\n"
    )

    c = Cap()
    cg26_battery_parity(c, status=st_ok, workflow=wf_ok, manifest=man_ok)
    cases.append(("CG-26 single-source manifest, status and workflow pass",
                  c.rows[0][0] == "OK" and c.rows[0][2] == 2))

    c = Cap()
    cg26_battery_parity(
        c,
        status=f"# S\n\n{BATTERY_HEADING}\n\nSee `{BATTERY_MANIFEST_FILE}`.\n\n```sh\necho hi\n```\n",
        workflow=wf_ok,
        manifest=man_ok,
    )
    cases.append(("CG-26 missing run_battery.py in status page fails",
                  c.rows[0][0] == "FAIL"
                  and any("must invoke" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=f"# S\n\n{BATTERY_HEADING}\n\n```sh\n{BATTERY_RUNNER_CMD}\n```\n",
        workflow=wf_ok,
        manifest=man_ok,
    )
    cases.append(("CG-26 missing battery.json link in status page fails",
                  c.rows[0][0] == "FAIL"
                  and any("must link or name" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow="jobs:\n  checks:\n    steps:\n      - with:\n          fetch-depth: 0\n      - run: echo hi\n",
        manifest=man_ok,
    )
    cases.append(("CG-26 missing run_battery.py in workflow fails",
                  c.rows[0][0] == "FAIL"
                  and any("must run" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow=f"jobs:\n  checks:\n    steps:\n      - run: {BATTERY_RUNNER_CMD}\n",
        manifest=man_ok,
    )
    cases.append(("CG-26 missing fetch-depth: 0 in workflow fails",
                  c.rows[0][0] == "FAIL"
                  and any("fetch-depth: 0" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=(
            f"# S\n\n{BATTERY_HEADING}\n\nSee `{BATTERY_MANIFEST_FILE}`.\n\n"
            f"```sh\n{BATTERY_RUNNER_CMD}\npython3 scripts/a.py\n```\n"
        ),
        workflow=wf_ok,
        manifest=man_ok,
    )
    cases.append(("CG-26 duplicated battery command in status page fails",
                  c.rows[0][0] == "FAIL"
                  and any("duplicates battery command" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow=wf_ok + "      - run: python3 scripts/a.py\n",
        manifest=man_ok,
    )
    cases.append(("CG-26 duplicated battery command in workflow fails",
                  c.rows[0][0] == "FAIL"
                  and any("duplicates battery command" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow=(
            "jobs:\n  checks:\n    steps:\n"
            "      - uses: actions/checkout@v4\n"
            "        with:\n"
            "          fetch-depth: 0\n"
            "      - name: multi-line run\n"
            "        run: |\n"
            f"          {BATTERY_RUNNER_CMD}\n"
            "          python3 scripts/a.py\n"
        ),
        manifest=man_ok,
    )
    cases.append(("CG-26 multi-line YAML run: | duplicated command fails",
                  c.rows[0][0] == "FAIL"
                  and any("duplicates battery command" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=(
            f"# S\n\n{BATTERY_HEADING}\n\nSee `{BATTERY_MANIFEST_FILE}`.\n\n"
            f"```sh\n{BATTERY_RUNNER_CMD}\n```\n\n"
            "```bash\npython3 scripts/b.py --check\n```\n"
        ),
        workflow=wf_ok,
        manifest=man_ok,
    )
    cases.append(("CG-26 second/bash fenced block duplication in status page fails",
                  c.rows[0][0] == "FAIL"
                  and any("duplicates battery command" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow=wf_ok,
        manifest=json.dumps({
            "schema": BATTERY_SCHEMA,
            "stages": [{"name": "core", "commands": [
                {"name": "a", "command": "python3 scripts/a.py", "kind": "bogus"},
            ]}],
        }),
    )
    cases.append(("CG-26 invalid command kind in battery.json fails",
                  c.rows[0][0] == "FAIL"
                  and any("invalid kind" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c, status=st_ok, workflow=wf_ok, manifest='{"schema": "bad/0", "stages": []}',
    )
    cases.append(("CG-26 invalid battery.json schema fails",
                  c.rows[0][0] == "FAIL"
                  and any("schema mismatch" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c,
        status=st_ok,
        workflow=wf_ok,
        manifest=json.dumps({
            "schema": BATTERY_SCHEMA,
            "stages": [{"name": "core", "commands": [
                {"name": "dup", "command": "python3 scripts/a.py"},
                {"name": "dup", "command": "python3 scripts/b.py"},
            ]}],
        }),
    )
    cases.append(("CG-26 duplicate command name in battery.json fails",
                  c.rows[0][0] == "FAIL"
                  and any("duplicate command name" in d for d in c.rows[0][4])))

    c = Cap()
    cg26_battery_parity(
        c, status="# S\n\nno heading here\n", workflow=wf_ok, manifest=man_ok,
    )
    cases.append(("CG-26 missing status section fails",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg26_battery_parity(c, status="", workflow=wf_ok, manifest=man_ok)
    cases.append(("CG-26 unreadable input warns rather than passing",
                  c.rows[0][0] == "WARN"))
    return cases


@check(
    "CG-26",
    owner=(
        "record: `PROJECT-STATUS.md` §\"How to verify this page\" and "
        "`.github/workflows/governance-docs.yml` both invoke the single "
        "canonical battery (`python3 scripts/run_battery.py` over "
        "`scripts/battery.json`, GT-4 `syzygy-bpyt.2.4`) without "
        "duplicating individual commands; this check enforces that "
        "single-source contract"
    ),
    fixtures=(_cg26_fixtures,),
    order=26,
)
def _run_cg26(ctx):
    cg26_battery_parity(ctx.res)


# --------------------------------------------------------------- CG-28

def cg28_boundary_register(res):
    register = load_sibling("build_boundary_register")
    examined, failure = register.check(register.reader(Path(get_root())))
    res.add("FAIL" if failure else "OK", "CG-28  exact N6 boundary register",
            examined, int(failure is not None), unit="entry",
            details=(failure,) if failure else ())


def _cg28_fixtures():
    return [
        (f"CG-28 boundary register {name}", passed)
        for name, passed in load_sibling("build_boundary_register").selftest_cases()
    ]


@check(
    "CG-28",
    owner=(
        "mechanical — N6 slice 3 in archived "
        "compact-archive/2026-12-governance:docs/pursuits/2026-09-22-vision-pursuit.md "
        "and A-24's register distinction; exact source and mapping integrity only"
    ),
    fixtures=(_cg28_fixtures,),
    order=28,
)
def _run_cg28(ctx):
    cg28_boundary_register(ctx.res)
