"""Shared selftest assertion, refusal capture, and temp-git helpers."""

from __future__ import annotations

from collections.abc import Callable
import pathlib
import subprocess


def refused(
    fn: Callable[[], object],
    exc_type: type[BaseException] | tuple[type[BaseException], ...] = ValueError,
) -> str | None:
    """Call ``fn()`` and return ``str(exc)`` if ``exc_type`` is raised, else ``None``."""
    try:
        fn()
    except exc_type as exc:
        return str(exc)
    return None


def assert_raises(
    fn: Callable[[], object],
    exc_type: type[BaseException] | tuple[type[BaseException], ...] = ValueError,
    *,
    match: str | None = None,
) -> str:
    """Assert ``fn()`` raises ``exc_type`` (optionally containing ``match``)."""
    msg = refused(fn, exc_type)
    if msg is None:
        raise AssertionError(f"expected {exc_type} to be raised, but call succeeded")
    if match is not None and match not in msg:
        raise AssertionError(f"expected {match!r} in error message, got {msg!r}")
    return msg


class ExpectRunner:
    """Accumulate and print ``ok  ``/``FAIL`` selftest outcomes."""

    def __init__(self) -> None:
        self.total = 0
        self.failed = 0

    def expect(self, name: str, ok: bool, got: object) -> bool:
        self.total += 1
        if not ok:
            self.failed += 1
        print(f"{'ok  ' if ok else 'FAIL'}  {name}: {got}")
        return ok


def init_temp_git_repo(
    repo: pathlib.Path,
    *,
    name: str = "selftest",
    email: str = "selftest@example.invalid",
    branch: str | None = None,
) -> None:
    """Initialize a scratch Git repository with deterministic local config."""
    repo.mkdir(parents=True, exist_ok=True)
    init_cmd = ["git", "-C", str(repo), "init", "-q"]
    if branch is not None:
        init_cmd.extend(["-b", branch])
    subprocess.run(init_cmd, check=True, capture_output=True)
    for key, value in (
        ("gc.auto", "0"),
        ("maintenance.auto", "false"),
        ("user.email", email),
        ("user.name", name),
    ):
        subprocess.run(
            ["git", "-C", str(repo), "config", key, value],
            check=True,
            capture_output=True,
        )
