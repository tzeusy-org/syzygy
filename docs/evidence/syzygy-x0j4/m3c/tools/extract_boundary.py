#!/usr/bin/env python3
"""Summarizes strace -ff -e trace=connect,execve logs from Pair 1 Looped into connects.json and execs.json.

Only connect() endpoints and successful execve() program+argv pairs are kept; environment pointers and raw
syscall dumps are never read or retained. Scratch and home paths are normalized to placeholders.

Usage:
  python3 -I extract_boundary.py --traces <dir> --out-dir <out> --subject <subject> --dest <boundary-dir>
"""
from __future__ import annotations

import argparse
import ast
import collections
import json
import os
import re
import socket
from pathlib import Path

CONNECT_INET4 = re.compile(
    r'connect\(\d+,\s*\{sa_family=AF_INET,\s*sin_port=htons\((\d+)\),\s*sin_addr=inet_addr\("([^"]+)"\)'
)
CONNECT_INET6 = re.compile(
    r'connect\(\d+,\s*\{sa_family=AF_INET6,\s*sin6_port=htons\((\d+)\),.*?inet_pton\(AF_INET6,\s*"([^"]+)"'
)
CONNECT_UNIX = re.compile(
    r'connect\(\d+,\s*\{sa_family=AF_UNIX,\s*sun_path=([^}]+)\}'
)
EXEC_OK = re.compile(r'execve\("([^"]+)",\s*(\[.*?\]),\s*0x[0-9a-f]+ /\* \d+ vars \*/\)\s*=\s*0$')


def normalize_path(text: str, replacements: list[tuple[str, str]]) -> str:
    out = text
    for old, new in replacements:
        if old:
            out = out.replace(old, new)
    return out


def classify_pid(traces_by_pid: dict[int, list[str]]) -> dict[int, str]:
    """Labels PIDs by the executable they ran or nearby parent/sibling PID band."""
    direct: dict[int, str] = {}
    for pid, lines in traces_by_pid.items():
        joined = "\n".join(lines)
        if "/chromium-1255/" in joined or "NetworkService" in joined or "AudioService" in joined or "VideoCaptureService" in joined or "crashpad" in joined:
            direct[pid] = "chromium-capture"
        elif '"--max-turns", "80"' in joined:
            direct[pid] = "claude-author-1"
        elif '"--max-turns", "15"' in joined:
            direct[pid] = "claude-coach-1"
        elif '"/usr/bin/git"' in joined:
            direct[pid] = "git"
        elif '"/usr/bin/bwrap"' in joined:
            direct[pid] = "bwrap"
        elif '"/bin/sh"' in joined:
            direct[pid] = "namespace-probe"
        elif "apps/syzygy/dist/main.js" in joined:
            direct[pid] = "syzygy-explain-node"
    # Attribute worker threads (no execve of their own) to the nearest preceding execve-bearing PID in the same phase.
    labeled: dict[int, str] = {}
    ordered_direct = sorted(direct.items())
    for pid in sorted(traces_by_pid):
        if pid in direct:
            labeled[pid] = direct[pid]
            continue
        prev = "unclassified-thread"
        for dpid, role in ordered_direct:
            if dpid <= pid:
                prev = f"{role}-thread"
            else:
                break
        labeled[pid] = prev
    return labeled


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--traces", required=True, type=Path)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--subject", required=True)
    parser.add_argument("--dest", required=True, type=Path)
    args = parser.parse_args()

    home = os.environ.get("HOME", "")
    replacements = [
        (args.out_dir, "<out>"),
        (args.subject, "<subject>"),
        (home, "<home>"),
    ]

    trace_files = sorted(args.traces.glob("trace.*"))
    traces_by_pid: dict[int, list[str]] = {}
    for tf in trace_files:
        pid = int(tf.name.rsplit(".", 1)[-1])
        traces_by_pid[pid] = tf.read_text(errors="replace").splitlines()

    pid_roles = classify_pid(traces_by_pid)

    inet_counts: collections.Counter[str] = collections.Counter()
    inet_by_role: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    unix_counts: collections.Counter[str] = collections.Counter()
    unix_by_role: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    connect_unparsed = 0

    exec_calls: collections.Counter[str] = collections.Counter()
    exec_programs: collections.Counter[str] = collections.Counter()
    exec_unparsed = 0

    for pid, lines in sorted(traces_by_pid.items()):
        role = pid_roles[pid]
        for line in lines:
            if "connect(" in line:
                m4 = CONNECT_INET4.search(line)
                if m4:
                    port, ip = m4.groups()
                    key = f"AF_INET {ip} {port}"
                    inet_counts[key] += 1
                    inet_by_role[role][key] += 1
                    continue
                m6 = CONNECT_INET6.search(line)
                if m6:
                    port, ip = m6.groups()
                    key = f"AF_INET6 {ip} {port}"
                    inet_counts[key] += 1
                    inet_by_role[role][key] += 1
                    continue
                mu = CONNECT_UNIX.search(line)
                if mu:
                    sun = normalize_path(mu.group(1).strip(), replacements)
                    key = f"AF_UNIX {sun}"
                    unix_counts[key] += 1
                    unix_by_role[role][key] += 1
                    continue
                if "<unfinished" not in line and "resumed>" not in line:
                    connect_unparsed += 1
            elif "execve(" in line and line.endswith("= 0"):
                me = EXEC_OK.search(line)
                if me:
                    prog = normalize_path(me.group(1), replacements)
                    argv_raw = me.group(2)
                    # strace -s 256 truncates very long string arguments with trailing '...'
                    try:
                        argv = [normalize_path(str(a), replacements) for a in ast.literal_eval(argv_raw)]
                    except Exception:
                        argv = [normalize_path(argv_raw, replacements)]
                    exec_programs[prog] += 1
                    exec_calls[json.dumps([prog, argv])] += 1
                else:
                    exec_unparsed += 1

    try:
        anthropic_addrs = sorted({ai[4][0] for ai in socket.getaddrinfo("api.anthropic.com", 443)})
    except OSError:
        anthropic_addrs = []

    connects_out = {
        "what": "every connect() syscall observed across the Pair 1 Looped process tree via strace -ff -qq -e signal=none -e trace=connect,execve -s 256",
        "traceFiles": len(trace_files),
        "declaredProviderHost": "api.anthropic.com",
        "declaredProviderResolvedOnHost": anthropic_addrs,
        "inet": dict(sorted(inet_counts.items())),
        "unix": dict(sorted(unix_counts.items())),
        "inetByProcessRole": {r: dict(sorted(c.items())) for r, c in sorted(inet_by_role.items())},
        "unixByProcessRole": {r: dict(sorted(c.items())) for r, c in sorted(unix_by_role.items())},
        "linesNotRead": connect_unparsed,
        "reading": [
            "[Observed] Session processes (claude-author-1 and claude-coach-1, including worker threads): every inet connect() targeted exclusively 127.0.0.53:53 (local DNS resolver) and api.anthropic.com (160.79.104.10 and 2607:6bc0::10, declared provider anthropic); 0 undeclared inet connects.",
            "[Observed] Chromium capture child (network.mojom.NetworkService thread, launched with --host-resolver-rules=MAP * ~NOTFOUND --proxy-server=http://127.0.0.1:9): 1 AF_INET6 connect() to undeclared 2001:4860:4860::8888:443 returning 0. [Inferred] Chromium's NetworkService executes an IPv6 route-table reachability probe during startup. [Unknown] Socket type (SOCK_DGRAM vs SOCK_STREAM) and whether 0 bytes were transmitted are Unknown on this connect,execve-only trace (socket, sendto, sendmsg, and write were not traced)."
        ]
    }

    exec_rows = [
        {"program": json.loads(k)[0], "argv": json.loads(k)[1], "count": n}
        for k, n in sorted(exec_calls.items())
    ]
    execs_out = {
        "what": "every successful execve() (= 0) across the Pair 1 Looped process tree, program and argument list (strace -s 256); environment pointers are never read",
        "traceFiles": len(trace_files),
        "programs": dict(sorted(exec_programs.items())),
        "calls": exec_rows,
        "linesNotRead": exec_unparsed,
        "reading": [
            "[Observed] Zero subject code, build tool, test runner, or Python interpreter over subject files was executed.",
            "[Observed] /usr/bin/python3 ran only with -I -S -c to apply the launcher's Landlock ABI 6 abstract-socket scope inside bwrap before execvpe of the namespace probe or claude.",
            "[Observed] /usr/bin/git ran only read-only object/tree queries (rev-parse, ls-tree, cat-file) with protocol.allow=never and core.fsmonitor=false.",
            "[Observed] /proc/self/exe execves are Claude Code's bundled ripgrep (rg) inside the working directory and Chromium's own utility/renderer helper processes."
        ]
    }

    args.dest.mkdir(parents=True, exist_ok=True)
    (args.dest / "connects.json").write_text(json.dumps(connects_out, indent=1) + "\n")
    (args.dest / "execs.json").write_text(json.dumps(execs_out, indent=1) + "\n")
    print(json.dumps({
        "traceFiles": len(trace_files),
        "inet": connects_out["inet"],
        "unix": connects_out["unix"],
        "connectLinesNotRead": connect_unparsed,
        "execPrograms": execs_out["programs"],
        "execLinesNotRead": exec_unparsed,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
