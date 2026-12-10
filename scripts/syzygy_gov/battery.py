"""Shared stdlib-only loader and validator for ``scripts/battery.json``."""

from __future__ import annotations

from dataclasses import dataclass
import json
import pathlib

SCHEMA_VERSION = "syzygy-governance-battery/1"
VALID_KINDS = frozenset({"check", "orientation"})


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


def normalize_command(command: str) -> str:
    """Collapse internal whitespace for exact cross-file command comparison."""
    return " ".join(command.split())


def parse_battery_text(
    raw_text: str,
    *,
    source: str = "scripts/battery.json",
) -> tuple[tuple[BatteryStage, ...], list[str]]:
    """Parse and validate battery JSON text, returning ``(stages, findings)``.

    Both ``scripts/run_battery.py`` and ``scripts/check_governance.py`` (CG-26)
    call this one validator so schema, stage/command uniqueness, ``kind``,
    whitespace normalization, and non-empty ``python3`` check rules stay identical.
    """
    try:
        data = json.loads(raw_text)
    except (ValueError, TypeError) as exc:
        return (), [f"{source} — invalid JSON: {exc}"]

    if not isinstance(data, dict) or data.get("schema") != SCHEMA_VERSION:
        got = data.get("schema") if isinstance(data, dict) else type(data).__name__
        return (), [
            f"{source} — schema mismatch: expected {SCHEMA_VERSION!r}, got {got!r}"
        ]

    raw_stages = data.get("stages")
    if not isinstance(raw_stages, list) or not raw_stages:
        return (), [f"{source} — must declare at least one stage"]

    findings: list[str] = []
    seen_stages: set[str] = set()
    seen_commands: set[str] = set()
    stages: list[BatteryStage] = []

    for idx, raw_stage in enumerate(raw_stages):
        if not isinstance(raw_stage, dict):
            findings.append(f"{source} — stage[{idx}] must be a JSON object")
            continue
        sname = raw_stage.get("name")
        if not isinstance(sname, str) or not sname.strip():
            findings.append(f"{source} — stage[{idx}] missing non-empty name")
            continue
        if sname in seen_stages:
            findings.append(f"{source} — duplicate stage name: {sname!r}")
        seen_stages.add(sname)

        sdesc = str(raw_stage.get("description") or "").strip()
        raw_cmds = raw_stage.get("commands")
        if not isinstance(raw_cmds, list) or not raw_cmds:
            findings.append(f"{source} — stage {sname!r} must declare at least one command")
            continue

        cmds: list[BatteryCommand] = []
        for cidx, raw_cmd in enumerate(raw_cmds):
            if not isinstance(raw_cmd, dict):
                findings.append(f"{source} — stage {sname!r} command[{cidx}] must be a JSON object")
                continue
            cname = raw_cmd.get("name")
            ccmd = raw_cmd.get("command")
            ckind = raw_cmd.get("kind", "check")
            if not isinstance(cname, str) or not cname.strip():
                findings.append(f"{source} — stage {sname!r} command[{cidx}] missing non-empty name")
                continue
            if cname in seen_commands:
                findings.append(f"{source} — duplicate command name: {cname!r}")
            seen_commands.add(cname)
            if not isinstance(ccmd, str) or not ccmd.strip():
                findings.append(f"{source} — command {cname!r} missing non-empty command string")
                continue
            if not isinstance(ckind, str) or ckind not in VALID_KINDS:
                findings.append(f"{source} — command {cname!r} has invalid kind {ckind!r}")
                continue
            cmds.append(
                BatteryCommand(
                    stage=sname,
                    name=cname,
                    command=normalize_command(ccmd),
                    kind=ckind,
                )
            )

        stages.append(BatteryStage(name=sname, description=sdesc, commands=tuple(cmds)))

    all_cmds = [c for st in stages for c in st.commands]
    if not any(c.command.startswith("python3 ") for c in all_cmds):
        findings.append(f"{source} — declares zero python3 checks")

    return tuple(stages), findings


def load_battery(manifest_path: pathlib.Path) -> tuple[BatteryStage, ...]:
    """Load and validate a battery manifest file; raise ``ValueError`` on any finding."""
    if not manifest_path.is_file():
        raise ValueError(f"battery manifest absent: {manifest_path}")
    try:
        raw_text = manifest_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ValueError(f"battery manifest unreadable ({manifest_path}): {exc}") from exc
    stages, findings = parse_battery_text(raw_text, source=str(manifest_path))
    if findings:
        raise ValueError("; ".join(findings))
    return stages
