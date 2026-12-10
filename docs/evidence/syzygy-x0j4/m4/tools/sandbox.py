#!/usr/bin/env python3
"""Bubblewrap-confined runner for Claude Code 2.1.341 M4 sessions.

Mirrors apps/syzygy/src/explain/session-runner.ts:
- User/PID/IPC/UTS/cgroup namespaces via /usr/bin/bwrap
- Read-only root filesystem, private /dev and /proc
- Empty tmpfs over /tmp, /run, /var, and $HOME (physically hiding the host repo)
- Read-only binds for claude binary, credentials, and stub-resolv.conf only
- Landlock ABI 6 abstract unix socket scope before execvpe
- Read-only /tmp/work mounts for the specific session payload only
- Clean per-session writable TMPDIR at /tmp/m4-tmp, removed after exit
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

BWRAP_PATH = "/usr/bin/bwrap"
PYTHON_PATH = "/usr/bin/python3"
DEFAULT_MODEL = "claude-sonnet-5-5"

ABSTRACT_SOCKET_SCOPE = "\n".join([
    "import ctypes, os, struct, sys",
    "libc = ctypes.CDLL(None, use_errno=True)",
    "libc.syscall.restype = ctypes.c_long",
    "L = ctypes.c_long",
    "def fail(why):",
    "    sys.stderr.write('abstract socket scope: ' + why + '\\n')",
    "    sys.exit(126)",
    "if libc.syscall(L(444), None, L(0), L(1)) < 6:",
    "    fail('this kernel has no Landlock abstract unix socket scope (ABI 6)')",
    "attr = struct.pack('=QQQ', 0, 0, 1)",
    "fd = libc.syscall(L(444), attr, L(len(attr)), L(0))",
    "if fd < 0 or libc.prctl(38, L(1), L(0), L(0), L(0)) != 0 or libc.syscall(L(446), L(fd), L(0)) != 0:",
    "    fail(os.strerror(ctypes.get_errno()))",
    "os.close(fd)",
    "environ = open('/proc/self/environ', 'rb').read().split(b'\\0')",
    "os.execvpe(sys.argv[1], sys.argv[1:], dict(os.fsdecode(entry).split('=', 1) for entry in environ if b'=' in entry))",
])


def claude_cli_options(max_turns: int, model: str = DEFAULT_MODEL) -> list[str]:
    return [
        "-p",
        "--model", model,
        "--output-format", "json",
        "--tools", "Read,Glob,Grep",
        "--disallowedTools", "Bash,WebFetch,WebSearch",
        "--strict-mcp-config",
        "--setting-sources", "",
        "--disable-slash-commands",
        "--permission-mode", "dontAsk",
        "--no-session-persistence",
        "--max-turns", str(max_turns),
    ]


def run_confined_claude(
    prompt: str,
    *,
    ro_binds: list[tuple[str, str]] | None = None,
    hide_tmpfs_paths: list[str] | None = None,
    max_turns: int = 12,
    model: str = DEFAULT_MODEL,
    timeout_seconds: int = 600,
) -> dict[str, Any]:
    """Execute one fresh bwrap-confined `claude -p` session and return parsed result metadata."""
    home = os.environ["HOME"]
    path_env = os.environ["PATH"]
    claude_bin = f"{home}/.local/bin/claude"
    creds_path = f"{home}/.claude/.credentials.json"
    resolv_path = "/run/systemd/resolve/stub-resolv.conf"

    scratch = Path(tempfile.mkdtemp(prefix="m4-run-", dir="/tmp"))
    work_root = scratch / "work"
    tmp_dir = scratch / "tmp"
    work_root.mkdir(parents=True, exist_ok=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    binds = list(ro_binds or [])
    hidden_subpaths = list(hide_tmpfs_paths or [])

    try:
        # Ensure target mount points exist under work_root when binding subdirectories into /tmp/work
        for host_src, guest_dst in binds:
            if not guest_dst.startswith("/tmp/work/"):
                raise ValueError(f"ro_bind destination must live under /tmp/work/: {guest_dst}")
            rel = guest_dst[len("/tmp/work/"):]
            mount_stub = work_root / rel
            if Path(host_src).is_dir():
                mount_stub.mkdir(parents=True, exist_ok=True)
            else:
                mount_stub.parent.mkdir(parents=True, exist_ok=True)
                mount_stub.touch()

        bwrap_cmd: list[str] = [
            BWRAP_PATH,
            "--die-with-parent",
            "--new-session",
            "--unshare-user",
            "--disable-userns",
            "--unshare-pid",
            "--unshare-ipc",
            "--unshare-uts",
            "--unshare-cgroup-try",
            "--ro-bind", "/", "/",
            "--dev", "/dev",
            "--proc", "/proc",
            "--tmpfs", "/tmp",
            "--tmpfs", "/run",
            "--tmpfs", "/var",
            "--tmpfs", home,
            "--ro-bind-try", claude_bin, claude_bin,
            "--ro-bind-try", creds_path, creds_path,
            "--ro-bind-try", resolv_path, resolv_path,
            "--bind", str(tmp_dir), "/tmp/m4-tmp",
            "--ro-bind", str(work_root), "/tmp/work",
        ]

        for host_src, guest_dst in binds:
            bwrap_cmd.extend(["--ro-bind", str(Path(host_src).resolve()), guest_dst])

        for sub in hidden_subpaths:
            bwrap_cmd.extend(["--tmpfs", sub])

        for ro_target in ["/tmp", "/run", "/var", home, "/dev", *hidden_subpaths]:
            bwrap_cmd.extend(["--remount-ro", ro_target])

        bwrap_cmd.extend([
            "--chdir", "/tmp/work",
            "--", PYTHON_PATH, "-I", "-S", "-c", ABSTRACT_SOCKET_SCOPE,
            claude_bin,
            *claude_cli_options(max_turns=max_turns, model=model),
        ])

        env = {
            "HOME": home,
            "PATH": path_env,
            "TMPDIR": "/tmp/m4-tmp",
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        }

        t0 = time.monotonic()
        try:
            proc = subprocess.run(
                bwrap_cmd,
                input=prompt,
                text=True,
                capture_output=True,
                env=env,
                timeout=timeout_seconds,
            )
            elapsed = round(time.monotonic() - t0, 3)
            timed_out = False
        except subprocess.TimeoutExpired as exc:
            elapsed = round(time.monotonic() - t0, 3)
            timed_out = True
            return {
                "exit": None,
                "timedOut": True,
                "wallClockSeconds": elapsed,
                "isError": True,
                "subtype": "timeout",
                "stopReason": None,
                "numTurns": None,
                "durationMs": None,
                "modelsRequested": [model],
                "modelsReported": [],
                "usage": None,
                "modelUsage": None,
                "totalCostUsd": None,
                "result": "",
                "stderrPreview": (exc.stderr or "")[:500] if isinstance(exc.stderr, str) else "",
            }

        raw_stdout = proc.stdout.strip()
        parsed: dict[str, Any] | None = None
        parse_error: str | None = None
        if raw_stdout:
            try:
                parsed = json.loads(raw_stdout)
            except json.JSONDecodeError as exc:
                parse_error = f"JSONDecodeError: {exc}"

        if parsed is None:
            return {
                "exit": proc.returncode,
                "timedOut": timed_out,
                "wallClockSeconds": elapsed,
                "isError": True,
                "subtype": "unparseable-output",
                "stopReason": None,
                "numTurns": None,
                "durationMs": None,
                "modelsRequested": [model],
                "modelsReported": [],
                "usage": None,
                "modelUsage": None,
                "totalCostUsd": None,
                "result": "",
                "parseError": parse_error,
                "stderrPreview": proc.stderr[:500],
            }

        usage_raw = parsed.get("usage") or {}
        usage_clean = {
            "input_tokens": usage_raw.get("input_tokens"),
            "output_tokens": usage_raw.get("output_tokens"),
            "cache_creation_input_tokens": usage_raw.get("cache_creation_input_tokens"),
            "cache_read_input_tokens": usage_raw.get("cache_read_input_tokens"),
        }
        model_usage = parsed.get("modelUsage") or {}
        return {
            "exit": proc.returncode,
            "timedOut": timed_out,
            "wallClockSeconds": elapsed,
            "isError": bool(parsed.get("is_error", proc.returncode != 0)),
            "subtype": parsed.get("subtype"),
            "stopReason": parsed.get("stop_reason"),
            "numTurns": parsed.get("num_turns"),
            "durationMs": parsed.get("duration_ms"),
            "modelsRequested": [model],
            "modelsReported": sorted(model_usage.keys()),
            "usage": usage_clean,
            "modelUsage": model_usage,
            "totalCostUsd": parsed.get("total_cost_usd"),
            "result": parsed.get("result") or "",
            "permissionDenials": len(parsed.get("permission_denials") or []),
            "stderrPreview": proc.stderr[:500] if proc.stderr else "",
        }
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
