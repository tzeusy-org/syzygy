"""Shared temp-tree, temp-git-repo, and mutation helpers for ``scripts/tests/``.

Stdlib-only, Python 3.10+. Reuses ``scripts/syzygy_gov/selftest.py`` for Git
repository initialization rather than duplicating local Git config boilerplate.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = SCRIPTS_DIR.parent


def ensure_scripts_on_path() -> None:
    """Make sibling modules under ``scripts/`` importable without shadowing ``scripts/tests/``."""
    scripts_str = str(SCRIPTS_DIR)
    if scripts_str not in sys.path:
        sys.path.append(scripts_str)


ensure_scripts_on_path()

from syzygy_gov.selftest import init_temp_git_repo  # noqa: E402


def write_text(root: Path, rel: str, text: str) -> Path:
    """Write UTF-8 text to ``root / rel``, creating parent directories."""
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def write_bytes(root: Path, rel: str, data: bytes) -> Path:
    """Write raw bytes to ``root / rel``, creating parent directories."""
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


def write_files(
    root: Path,
    files: Mapping[str, str | bytes] | None = None,
    links: Mapping[str, str] | None = None,
) -> None:
    """Populate a temporary directory with text/binary files and symlinks."""
    if files:
        for rel, body in files.items():
            if isinstance(body, bytes):
                write_bytes(root, rel, body)
            else:
                write_text(root, rel, body)
    if links:
        for rel, target in links.items():
            path = root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            os.symlink(target, path)


def replace_exact(root: Path, rel: str, old: str, new: str) -> None:
    """Replace ``old`` with ``new`` in ``root / rel``; fail loudly if absent."""
    path = root / rel
    text = path.read_text(encoding="utf-8")
    if old not in text:
        raise AssertionError(f"fixture mutation failed: {old!r} not in {rel}")
    path.write_text(text.replace(old, new), encoding="utf-8")


def replace_ws(root: Path, rel: str, phrase: str, new: str) -> None:
    """Replace every whitespace/blockquote-wrapped occurrence of ``phrase``."""
    path = root / rel
    text = path.read_text(encoding="utf-8")
    pattern = r"\s+(?:>\s*)?".join(re.escape(word) for word in phrase.split())
    updated, count = re.subn(pattern, new, text)
    if count == 0:
        raise AssertionError(f"fixture mutation failed: {phrase!r} not in {rel}")
    path.write_text(updated, encoding="utf-8")


@contextmanager
def temp_tree(
    files: Mapping[str, str | bytes] | None = None,
    *,
    links: Mapping[str, str] | None = None,
    prefix: str = "syzygy-test-tree-",
) -> Iterator[Path]:
    """Yield a scratch directory optionally populated with ``files`` and ``links``."""
    with tempfile.TemporaryDirectory(prefix=prefix) as tmp:
        root = Path(tmp)
        write_files(root, files=files, links=links)
        yield root


def git_commit_all(
    repo: Path,
    message: str,
    *,
    date: str | None = None,
    name: str = "selftest",
    email: str = "selftest@example.invalid",
) -> str:
    """Stage all files in ``repo``, commit without hooks/GPG, and return HEAD SHA."""
    env = dict(os.environ)
    if date is not None:
        env["GIT_AUTHOR_DATE"] = date
        env["GIT_COMMITTER_DATE"] = date
    subprocess.run(
        ["git", "-C", str(repo), "add", "--all"],
        check=True,
        capture_output=True,
        env=env,
    )
    subprocess.run(
        [
            "git",
            "-C",
            str(repo),
            "-c",
            f"user.name={name}",
            "-c",
            f"user.email={email}",
            "-c",
            f"core.hooksPath={repo / '.no-hooks'}",
            "commit",
            "--quiet",
            "--no-gpg-sign",
            "-m",
            message,
        ],
        check=True,
        capture_output=True,
        env=env,
    )
    return subprocess.check_output(
        ["git", "-C", str(repo), "rev-parse", "HEAD"],
        text=True,
    ).strip()


@contextmanager
def temp_git_repo(
    files: Mapping[str, str | bytes] | None = None,
    *,
    links: Mapping[str, str] | None = None,
    commit_message: str | None = None,
    branch: str | None = None,
    stage_only: bool = False,
    commit_date: str | None = None,
    name: str = "selftest",
    email: str = "selftest@example.invalid",
    prefix: str = "syzygy-test-git-",
) -> Iterator[Path]:
    """Yield an initialized scratch Git repository cleaned up on exit."""
    with tempfile.TemporaryDirectory(prefix=prefix) as tmp:
        repo = Path(tmp)
        init_temp_git_repo(repo, name=name, email=email, branch=branch)
        write_files(repo, files=files, links=links)
        if stage_only:
            subprocess.run(
                ["git", "-C", str(repo), "add", "--all"],
                check=True,
                capture_output=True,
            )
        elif commit_message is not None:
            git_commit_all(repo, commit_message, date=commit_date, name=name, email=email)
        yield repo


def safe_test_id(index: int, label: str, *, width: int = 2) -> str:
    """Build a deterministic, unique unittest method name from ``index`` and ``label``."""
    slug = re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_")
    if len(slug) > 72:
        slug = slug[:72].rstrip("_")
    return f"test_{index:0{width}d}_{slug or 'case'}"


CAP1_SPEC_DEPS_GOOD = """\
### Requirement: CAP1-REQ-001 \u2014 Alpha

body

```yaml
warrants:
  primary: RFC1-1
  doctrine: [VIS-2]
  contracts: [RFC1-1, RFC1-10]
  policies: []
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: CAP1-REQ-002 \u2014 Beta

body

```yaml
warrants:
  primary: SDR-36
  doctrine: []
  contracts: [RFC1-1]
  policies: []
  decisions: [SDR-36]
  topology: []
  parent_requirements: [CAP1-REQ-001]
```
"""


def make_fixture_suite(
    class_name: str,
    cases: Sequence[tuple[str, bool]],
    *,
    label: str,
    expected_count: int | None = None,
    width: int = 3,
    module: str | None = None,
) -> unittest.TestSuite:
    """Bind ``(name, passed)`` pairs into deterministic ``unittest.TestCase`` items."""
    if expected_count is not None and len(cases) != expected_count:
        raise AssertionError(
            f"{label}: expected {expected_count} fixture cases, got {len(cases)}"
        )
    suite = unittest.TestSuite()
    for index, (name, passed) in enumerate(cases, 1):
        method_name = safe_test_id(index, name, width=width)

        def _test(self: unittest.TestCase, _ok: bool = passed, _n: str = name) -> None:
            self.assertTrue(_ok, f"{label} fixture failed: {_n}")

        _test.__name__ = method_name
        _test.__doc__ = name
        namespace: dict[str, object] = {method_name: _test}
        if module is not None:
            namespace["__module__"] = module
        cls = type(class_name, (unittest.TestCase,), namespace)
        suite.addTest(cls(method_name))
    return suite
