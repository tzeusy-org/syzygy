"""Unified diff generation, patch target parsing, and git-apply helpers."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
import difflib
import pathlib
import re
import subprocess
import tempfile

DIFF_TARGET_RE = re.compile(r"^\+\+\+ b/(.+)$", re.MULTILINE)
DIFF_TARGET_NONSPACE_RE = re.compile(r"^\+\+\+ b/(\S[^\n]*)$", re.MULTILINE)


def patch_files(directory: pathlib.Path) -> list[pathlib.Path]:
    """Return sorted ``*.patch`` files directly inside ``directory``."""
    return sorted(directory.glob("*.patch"), key=lambda path: path.name)


def patch_targets(patch: pathlib.Path) -> list[str]:
    """Return all ``+++ b/<path>`` targets declared in ``patch``."""
    return DIFF_TARGET_RE.findall(patch.read_text(encoding="utf-8"))


def patch_target(patch: pathlib.Path) -> pathlib.Path:
    """Return the first ``+++ b/<path>`` target in ``patch``, or raise ``ValueError``."""
    match = DIFF_TARGET_RE.search(patch.read_text(encoding="utf-8"))
    if match is None:
        raise ValueError(f"patch has no target: {patch.name}")
    return pathlib.Path(match.group(1))


def apply_patches(
    current: Mapping[pathlib.Path, bytes],
    patches: Sequence[pathlib.Path],
    *,
    subjects: Sequence[pathlib.Path] | None = None,
) -> dict[pathlib.Path, bytes]:
    """Apply ``patches`` in order over ``current`` bytes in a temporary directory."""
    keys = tuple(current.keys()) if subjects is None else tuple(subjects)
    with tempfile.TemporaryDirectory() as temp:
        base = pathlib.Path(temp)
        for rel, body in current.items():
            target = base / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(body)
        for patch in patches:
            result = subprocess.run(
                ["git", "apply", "--whitespace=nowarn", str(patch)],
                cwd=base,
                capture_output=True,
                text=True,
            )
            if result.returncode != 0:
                raise ValueError(f"{patch.name} does not apply: {result.stderr.strip()}")
        return {rel: (base / rel).read_bytes() for rel in keys}


def unified_patch(
    rel: pathlib.Path,
    before: bytes,
    after: bytes,
    *,
    context: int = 2,
) -> str:
    """Render a unified diff for ``rel`` with prefix-free blank context lines."""
    rendered = "".join(
        difflib.unified_diff(
            before.decode("utf-8").splitlines(keepends=True),
            after.decode("utf-8").splitlines(keepends=True),
            fromfile=f"a/{rel.as_posix()}",
            tofile=f"b/{rel.as_posix()}",
            n=context,
        )
    )
    return rendered.replace("\n \n", "\n\n")


def package_patches(
    root: pathlib.Path,
    proposed: str | pathlib.Path,
) -> dict[str, list[str]]:
    """Return ``{target path: [patch rel paths]}`` for every patch under ``proposed``."""
    out: dict[str, list[str]] = {}
    base = root / proposed
    for patch in sorted(base.glob("*.patch")) if base.is_dir() else ():
        rel = patch.relative_to(root).as_posix()
        targets = DIFF_TARGET_NONSPACE_RE.findall(patch.read_text(encoding="utf-8"))
        for target in targets or ["<no target>"]:
            out.setdefault(target, []).append(rel)
    return out


def patch_package_findings(
    root: pathlib.Path,
    proposed: pathlib.Path,
    subjects: tuple[pathlib.Path, ...],
    spec: pathlib.Path,
    governing: pathlib.Path,
    generate: Callable[[str], tuple[str | None, list[str]]],
) -> list[str]:
    """Validate a bare-patch package in a scratch copy of ``subjects``."""
    patches = patch_files(root / proposed)
    if not patches:
        return [f"no patches under {proposed.as_posix()}"]
    names = {rel.as_posix() for rel in subjects}
    findings: list[str] = []
    for patch in patches:
        targets = patch_targets(patch)
        if len(targets) != 1 or targets[0] not in names:
            findings.append(f"{patch.name} targets {targets}, not exactly one subject")
    if findings:
        return findings
    with tempfile.TemporaryDirectory() as directory:
        base = pathlib.Path(directory)
        for rel in subjects:
            (base / rel).parent.mkdir(parents=True, exist_ok=True)
            (base / rel).write_bytes((root / rel).read_bytes())
        for patch in patches:
            done = subprocess.run(
                ["git", "apply", "--check", "--whitespace=nowarn", str(patch)],
                cwd=base,
                capture_output=True,
                text=True,
            )
            if done.returncode != 0:
                findings.append(f"{patch.name} does not apply: {done.stderr.strip()}")
        if findings:
            return findings
        for patch in patches:
            done = subprocess.run(
                ["git", "apply", "--whitespace=nowarn", str(patch)],
                cwd=base,
                capture_output=True,
                text=True,
            )
            if done.returncode != 0:
                return [f"{patch.name} does not apply in order: {done.stderr.strip()}"]
        out, errors = generate((base / spec).read_text(encoding="utf-8"))
        if errors or out is None:
            return ["patched spec warrants do not validate: " + " | ".join(errors)]
        if out.encode("utf-8") != (base / governing).read_bytes():
            findings.append("patched GOVERNING-DEPENDENCIES.md differs from its regeneration")
    return findings


def patch_package_apply(
    root: pathlib.Path,
    proposed: pathlib.Path,
    findings: Callable[[pathlib.Path], list[str]],
) -> int:
    """Apply ``proposed`` patches in place only after ``findings(root)`` is empty."""
    problems = findings(root)
    if problems:
        print("refusing to apply: " + " | ".join(problems))
        return 1
    for patch in patch_files(root / proposed):
        done = subprocess.run(
            ["git", "apply", "--whitespace=nowarn", str(patch)],
            cwd=root,
            capture_output=True,
            text=True,
        )
        if done.returncode != 0:
            print(f"{patch.name} did not apply: {done.stderr.strip()}")
            return 1
        print(f"applied {patch.name}")
    return 0
