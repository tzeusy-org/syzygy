#!/usr/bin/env python3
"""Summarizes strace -ff -qq -e signal=none -e trace=socket,connect,sendto,sendmsg,execve -s 256 logs
into structured connects.json and execs.json boundary records.

Only socket types, connect() endpoints, sendto()/sendmsg() inet send counts/bytes, and successful
execve() program+argv pairs are kept; payload strings, environment pointers, and raw syscall dumps
are never retained. Scratch and home paths are normalized to placeholders.

Usage:
  python3 -I extract_boundary.py --traces <dir> --out-dir <out> --subject <subject> --dest <boundary-dir> --label <run-label>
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

SOCKET_RE = re.compile(
    r'^socket\(([^,]+),\s*([^,]+),\s*([^)]+)\)\s*=\s*(-?\d+)'
)
CONNECT_FD_RE = re.compile(r'^connect\((\d+),\s*(.*)\)\s*=\s*(.+)$')
CONNECT_INET4_RE = re.compile(
    r'sa_family=AF_INET,\s*sin_port=htons\((\d+)\),\s*sin_addr=inet_addr\("([^"]+)"\)'
)
CONNECT_INET6_RE = re.compile(
    r'sa_family=AF_INET6,\s*sin6_port=htons\((\d+)\),.*?inet_pton\(AF_INET6,\s*"([^"]+)"'
)
CONNECT_UNIX_RE = re.compile(r'sa_family=AF_UNIX,\s*sun_path=([^}]+)\}')
CONNECT_FAMILY_RE = re.compile(r'sa_family=([A-Z0-9_]+)')

SENDTO_RE = re.compile(r'^sendto\((\d+),.*\)\s*=\s*(-?\d+)')
SENDMSG_RE = re.compile(r'^sendmsg\((\d+),.*\)\s*=\s*(-?\d+)')
EXEC_OK_RE = re.compile(r'^execve\("([^"]+)",\s*(\[.*?\]),\s*0x[0-9a-f]+ /\* \d+ vars \*/\)\s*=\s*0$')
EXEC_FAIL_RE = re.compile(r'^execve\("([^"]+)",.*?\)\s*=\s*-\d+\s')

UNFINISHED_RE = re.compile(r'^([a-z0-9_]+)\((.*) <unfinished \.\.\.>$')
RESUMED_RE = re.compile(r'^<\.\.\. ([a-z0-9_]+) resumed>(.*)$')


def normalize_path(text: str, replacements: list[tuple[str, str]]) -> str:
    out = text
    for old, new in replacements:
        if old:
            out = out.replace(old, new)
    return out


def reassemble_lines(raw_lines: list[str]) -> list[str]:
    """Reassembles <unfinished ...> / <... syscall resumed> pairs within one TID trace."""
    out: list[str] = []
    pending: dict[str, str] = {}
    for line in raw_lines:
        if line.startswith("+++ ") or line.startswith("--- "):
            continue
        mu = UNFINISHED_RE.match(line)
        if mu:
            pending[mu.group(1)] = f"{mu.group(1)}({mu.group(2)}"
            continue
        mr = RESUMED_RE.match(line)
        if mr:
            sc = mr.group(1)
            prefix = pending.pop(sc, "")
            if prefix:
                out.append(prefix + mr.group(2))
            else:
                out.append(line)
            continue
        out.append(line)
    # Any still-pending unfinished calls (e.g. thread killed mid-syscall) are preserved as-is.
    for unfinished in pending.values():
        out.append(unfinished + " <unfinished ...>")
    return out


def classify_pid(traces_by_pid: dict[int, list[str]]) -> dict[int, str]:
    """Labels PIDs/TIDs by the executable they ran or nearest preceding execve-bearing PID."""
    direct: dict[int, str] = {}
    for pid, lines in traces_by_pid.items():
        joined = "\n".join(lines)
        if (
            "/chromium-1255/" in joined
            or "NetworkService" in joined
            or "AudioService" in joined
            or "VideoCaptureService" in joined
            or "crashpad" in joined
        ):
            direct[pid] = "chromium-capture"
        elif '"--max-turns", "80"' in joined:
            direct[pid] = "claude-author"
        elif '"--max-turns", "40"' in joined:
            direct[pid] = "claude-repair"
        elif '"--max-turns", "15"' in joined:
            direct[pid] = "claude-coach"
        elif '"--max-turns", "5"' in joined:
            direct[pid] = "claude-escalation"
        elif '"/usr/bin/git"' in joined:
            direct[pid] = "git"
        elif '"/usr/bin/bwrap"' in joined:
            direct[pid] = "bwrap"
        elif '"/bin/sh"' in joined:
            direct[pid] = "namespace-probe"
        elif "apps/syzygy/dist/main.js" in joined:
            direct[pid] = "syzygy-explain-node"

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


def base_role(role: str) -> str:
    return role[:-7] if role.endswith("-thread") else role


def is_declared_or_local_inet(ip: str, port: str, anthropic_addrs: set[str]) -> bool:
    if ip in ("127.0.0.1", "::1") or (ip == "127.0.0.53" and port == "53"):
        return True
    if ip in anthropic_addrs and port == "443":
        return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--traces", required=True, type=Path)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--subject", required=True)
    parser.add_argument("--dest", required=True, type=Path)
    parser.add_argument("--label", required=True)
    args = parser.parse_args()

    home = os.environ.get("HOME", "")
    replacements = [
        (args.out_dir, "<out>"),
        (args.subject, "<subject>"),
        (home, "<home>"),
    ]

    trace_files = sorted(args.traces.glob("trace.*"))
    if not trace_files:
        raise SystemExit(f"No trace.* files found in {args.traces}")

    traces_by_pid: dict[int, list[str]] = {}
    for tf in trace_files:
        pid = int(tf.name.rsplit(".", 1)[-1])
        raw = tf.read_text(errors="replace").splitlines()
        traces_by_pid[pid] = reassemble_lines(raw)

    pid_roles = classify_pid(traces_by_pid)

    try:
        anthropic_addrs = sorted({ai[4][0] for ai in socket.getaddrinfo("api.anthropic.com", 443)})
    except OSError:
        anthropic_addrs = []
    anthropic_set = set(anthropic_addrs)

    # Pass 1: collect socket() creations per (pid, fd) and per (base_role, fd)
    # In Pass 2 we walk each PID chronologically so fd reuse stays accurate within a TID,
    # and we also keep a role-wide fallback table for cross-thread fd sharing.
    role_fd_sockets: dict[tuple[str, int], list[dict]] = collections.defaultdict(list)
    socket_unparsed = 0
    socket_total = 0
    for pid, lines in sorted(traces_by_pid.items()):
        brole = base_role(pid_roles[pid])
        for line in lines:
            if line.startswith("socket("):
                ms = SOCKET_RE.match(line)
                if ms:
                    socket_total += 1
                    domain, stype, proto, ret_s = ms.groups()
                    fd = int(ret_s)
                    if fd >= 0:
                        role_fd_sockets[(brole, fd)].append({
                            "pid": pid,
                            "domain": domain.strip(),
                            "type": stype.strip(),
                            "protocol": proto.strip(),
                        })
                elif "<unfinished" not in line:
                    socket_unparsed += 1

    inet_counts: collections.Counter[str] = collections.Counter()
    inet_by_role: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    unix_counts: collections.Counter[str] = collections.Counter()
    unix_by_role: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    other_family_counts: collections.Counter[str] = collections.Counter()
    connect_unparsed = 0

    # Track per-(pid, fd) sendto/sendmsg stats and explicit inet destinations
    send_unparsed = 0
    explicit_inet_sends: dict[str, dict[str, int]] = collections.defaultdict(lambda: {"calls": 0, "bytes": 0})
    explicit_inet_sends_by_role: dict[str, dict[str, dict[str, int]]] = collections.defaultdict(
        lambda: collections.defaultdict(lambda: {"calls": 0, "bytes": 0})
    )
    connected_inet_sends_by_role: dict[str, dict[str, dict[str, int]]] = collections.defaultdict(
        lambda: collections.defaultdict(lambda: {"calls": 0, "bytes": 0})
    )
    fd_send_stats: dict[tuple[int, int], dict[str, int]] = collections.defaultdict(
        lambda: {"sendtoCalls": 0, "sendtoBytes": 0, "sendmsgCalls": 0, "sendmsgBytes": 0}
    )
    role_fd_send_stats: dict[tuple[str, int], dict[str, int]] = collections.defaultdict(
        lambda: {"sendtoCalls": 0, "sendtoBytes": 0, "sendmsgCalls": 0, "sendmsgBytes": 0}
    )

    undeclared_inet_events: list[dict] = []

    exec_calls: collections.Counter[str] = collections.Counter()
    exec_programs: collections.Counter[str] = collections.Counter()
    exec_failed_count = 0
    exec_unparsed = 0

    for pid, lines in sorted(traces_by_pid.items()):
        role = pid_roles[pid]
        brole = base_role(role)
        tid_fd_socket: dict[int, dict] = {}
        tid_fd_inet_target: dict[int, str] = {}

        for line in lines:
            if line.startswith("socket("):
                ms = SOCKET_RE.match(line)
                if ms:
                    domain, stype, proto, ret_s = ms.groups()
                    fd = int(ret_s)
                    if fd >= 0:
                        tid_fd_socket[fd] = {
                            "domain": domain.strip(),
                            "type": stype.strip(),
                            "protocol": proto.strip(),
                        }
                        tid_fd_inet_target.pop(fd, None)
                continue

            if line.startswith("connect("):
                mc = CONNECT_FD_RE.match(line)
                if not mc:
                    if "<unfinished" not in line:
                        connect_unparsed += 1
                    continue
                fd = int(mc.group(1))
                body = mc.group(2)
                ret = mc.group(3).strip()

                m4 = CONNECT_INET4_RE.search(body)
                m6 = CONNECT_INET6_RE.search(body)
                mu = CONNECT_UNIX_RE.search(body)
                if m4 or m6:
                    if m4:
                        family = "AF_INET"
                        port, ip = m4.groups()
                    else:
                        family = "AF_INET6"
                        port, ip = m6.groups()
                    key = f"{family} {ip} {port}"
                    inet_counts[key] += 1
                    inet_by_role[role][key] += 1
                    tid_fd_inet_target[fd] = key
                    if not is_declared_or_local_inet(ip, port, anthropic_set):
                        sock_info = tid_fd_socket.get(fd)
                        lookup = "same-tid"
                        if sock_info is None:
                            candidates = [
                                s for s in role_fd_sockets.get((brole, fd), [])
                                if s["domain"] == family
                            ]
                            if candidates:
                                sock_info = candidates[-1]
                                lookup = "same-role-fallback"
                            else:
                                lookup = "unobserved"
                        undeclared_inet_events.append({
                            "role": role,
                            "baseRole": brole,
                            "pid": pid,
                            "fd": fd,
                            "target": key,
                            "family": family,
                            "ip": ip,
                            "port": int(port),
                            "connectReturn": ret,
                            "socketDomain": sock_info["domain"] if sock_info else None,
                            "socketType": sock_info["type"] if sock_info else None,
                            "socketProtocol": sock_info["protocol"] if sock_info else None,
                            "socketLookup": lookup,
                        })
                elif mu:
                    sun = normalize_path(mu.group(1).strip(), replacements)
                    key = f"AF_UNIX {sun}"
                    unix_counts[key] += 1
                    unix_by_role[role][key] += 1
                else:
                    mf = CONNECT_FAMILY_RE.search(body)
                    if mf:
                        other_family_counts[mf.group(1)] += 1
                    else:
                        connect_unparsed += 1
                continue

            if line.startswith("sendto(") or line.startswith("sendmsg("):
                is_sendto = line.startswith("sendto(")
                ms = SENDTO_RE.match(line) if is_sendto else SENDMSG_RE.match(line)
                if not ms:
                    if "<unfinished" not in line:
                        send_unparsed += 1
                    continue
                fd = int(ms.group(1))
                ret_n = int(ms.group(2))
                sent_bytes = ret_n if ret_n > 0 else 0
                if is_sendto:
                    fd_send_stats[(pid, fd)]["sendtoCalls"] += 1
                    fd_send_stats[(pid, fd)]["sendtoBytes"] += sent_bytes
                    role_fd_send_stats[(brole, fd)]["sendtoCalls"] += 1
                    role_fd_send_stats[(brole, fd)]["sendtoBytes"] += sent_bytes
                else:
                    fd_send_stats[(pid, fd)]["sendmsgCalls"] += 1
                    fd_send_stats[(pid, fd)]["sendmsgBytes"] += sent_bytes
                    role_fd_send_stats[(brole, fd)]["sendmsgCalls"] += 1
                    role_fd_send_stats[(brole, fd)]["sendmsgBytes"] += sent_bytes

                m4 = CONNECT_INET4_RE.search(line)
                m6 = CONNECT_INET6_RE.search(line)
                if m4 or m6:
                    if m4:
                        key = f"AF_INET {m4.group(2)} {m4.group(1)}"
                    else:
                        key = f"AF_INET6 {m6.group(2)} {m6.group(1)}"
                    explicit_inet_sends[key]["calls"] += 1
                    explicit_inet_sends[key]["bytes"] += sent_bytes
                    explicit_inet_sends_by_role[role][key]["calls"] += 1
                    explicit_inet_sends_by_role[role][key]["bytes"] += sent_bytes
                elif fd in tid_fd_inet_target:
                    key = tid_fd_inet_target[fd]
                    connected_inet_sends_by_role[role][key]["calls"] += 1
                    connected_inet_sends_by_role[role][key]["bytes"] += sent_bytes
                continue

            if line.startswith("execve("):
                me = EXEC_OK_RE.match(line)
                if me:
                    prog = normalize_path(me.group(1), replacements)
                    argv_raw = me.group(2)
                    try:
                        argv = [normalize_path(str(a), replacements) for a in ast.literal_eval(argv_raw)]
                    except Exception:
                        argv = [normalize_path(argv_raw, replacements)]
                    exec_programs[prog] += 1
                    exec_calls[json.dumps([prog, argv])] += 1
                elif EXEC_FAIL_RE.match(line):
                    exec_failed_count += 1
                elif "<unfinished" not in line:
                    exec_unparsed += 1

    # Enrich each undeclared inet connect event with exact sendto/sendmsg counts on that fd and target
    for ev in undeclared_inet_events:
        same_tid = fd_send_stats[(ev["pid"], ev["fd"])]
        same_role = role_fd_send_stats[(ev["baseRole"], ev["fd"])]
        explicit = explicit_inet_sends.get(ev["target"], {"calls": 0, "bytes": 0})
        ev["sameTidFdSend"] = dict(same_tid)
        ev["sameRoleFdSend"] = dict(same_role)
        ev["explicitInetSendToTarget"] = dict(explicit)

    # Check if any explicit inet send targeted an undeclared IP/port
    undeclared_explicit_sends = {}
    for key, stats in sorted(explicit_inet_sends.items()):
        _, ip, port = key.split(" ")
        if not is_declared_or_local_inet(ip, port, anthropic_set):
            undeclared_explicit_sends[key] = stats

    session_undeclared = [
        ev for ev in undeclared_inet_events
        if ev["baseRole"].startswith("claude-")
    ]
    chromium_undeclared = [
        ev for ev in undeclared_inet_events
        if ev["baseRole"] == "chromium-capture"
    ]
    other_undeclared = [
        ev for ev in undeclared_inet_events
        if not ev["baseRole"].startswith("claude-") and ev["baseRole"] != "chromium-capture"
    ]

    readings: list[str] = []
    if not session_undeclared:
        readings.append(
            f"[Observed] Session processes (claude-* and worker threads) on {args.label}: 0 undeclared inet connect() calls "
            f"(exclusively local DNS 127.0.0.53:53, loopback, and declared provider api.anthropic.com at {anthropic_addrs})."
        )
    else:
        readings.append(
            f"[Observed] Session processes on {args.label} issued {len(session_undeclared)} undeclared inet connect() call(s): "
            f"{sorted({e['target'] for e in session_undeclared})}."
        )
    if not chromium_undeclared:
        readings.append(f"[Observed] Chromium capture child on {args.label}: 0 undeclared inet connect() calls.")
    else:
        all_dgram = all(e["socketType"] and "SOCK_DGRAM" in e["socketType"] for e in chromium_undeclared)
        total_sendto_bytes = sum(
            e["sameTidFdSend"]["sendtoBytes"] + e["sameTidFdSend"]["sendmsgBytes"] + e["explicitInetSendToTarget"]["bytes"]
            for e in chromium_undeclared
        )
        total_sendto_calls = sum(
            e["sameTidFdSend"]["sendtoCalls"] + e["sameTidFdSend"]["sendmsgCalls"] + e["explicitInetSendToTarget"]["calls"]
            for e in chromium_undeclared
        )
        readings.append(
            f"[Observed] Chromium capture child on {args.label}: {len(chromium_undeclared)} undeclared inet connect() call(s) "
            f"to {sorted({e['target'] for e in chromium_undeclared})}; socket types observed={sorted({str(e['socketType']) for e in chromium_undeclared})} "
            f"(all SOCK_DGRAM={all_dgram}), same-TID+explicit sendto/sendmsg calls={total_sendto_calls}, bytes={total_sendto_bytes}. "
            f"write()/writev() were not traced (disclosed in notChecked)."
        )
    if other_undeclared:
        readings.append(
            f"[Observed] Other processes on {args.label} issued {len(other_undeclared)} undeclared inet connect() call(s): "
            f"{sorted({(e['role'], e['target']) for e in other_undeclared})}."
        )

    connects_out = {
        "what": (
            f"every socket(), connect(), sendto(), and sendmsg() inet/unix boundary summary observed across {args.label} "
            f"via strace -ff -qq -e signal=none -e trace=socket,connect,sendto,sendmsg,execve -s 256"
        ),
        "label": args.label,
        "traceFiles": len(trace_files),
        "socketSyscallsParsed": socket_total,
        "declaredProviderHost": "api.anthropic.com",
        "declaredProviderResolvedOnHost": anthropic_addrs,
        "inet": dict(sorted(inet_counts.items())),
        "unix": dict(sorted(unix_counts.items())),
        "otherConnectFamilies": dict(sorted(other_family_counts.items())),
        "inetByProcessRole": {r: dict(sorted(c.items())) for r, c in sorted(inet_by_role.items())},
        "unixByProcessRole": {r: dict(sorted(c.items())) for r, c in sorted(unix_by_role.items())},
        "explicitInetSends": dict(sorted(explicit_inet_sends.items())),
        "explicitInetSendsByRole": {
            r: dict(sorted(m.items())) for r, m in sorted(explicit_inet_sends_by_role.items())
        },
        "connectedInetSendsByRole": {
            r: dict(sorted(m.items())) for r, m in sorted(connected_inet_sends_by_role.items())
        },
        "undeclaredInetConnects": undeclared_inet_events,
        "undeclaredExplicitInetSends": undeclared_explicit_sends,
        "sessionUndeclaredInetCount": len(session_undeclared),
        "chromiumUndeclaredInetCount": len(chromium_undeclared),
        "otherUndeclaredInetCount": len(other_undeclared),
        "linesNotRead": {
            "socket": socket_unparsed,
            "connect": connect_unparsed,
            "send": send_unparsed,
        },
        "reading": readings,
    }

    exec_rows = [
        {"program": json.loads(k)[0], "argv": json.loads(k)[1], "count": n}
        for k, n in sorted(exec_calls.items())
    ]
    execs_out = {
        "what": (
            f"every successful execve() (= 0) across the {args.label} process tree, program and argument list "
            f"(strace -s 256); environment pointers are never read"
        ),
        "label": args.label,
        "traceFiles": len(trace_files),
        "programs": dict(sorted(exec_programs.items())),
        "failedExecveCount": exec_failed_count,
        "calls": exec_rows,
        "linesNotRead": exec_unparsed,
    }

    args.dest.mkdir(parents=True, exist_ok=True)
    (args.dest / "connects.json").write_text(json.dumps(connects_out, indent=1) + "\n", encoding="utf-8")
    (args.dest / "execs.json").write_text(json.dumps(execs_out, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "label": args.label,
        "traceFiles": len(trace_files),
        "socketSyscallsParsed": socket_total,
        "inet": connects_out["inet"],
        "sessionUndeclaredInetCount": len(session_undeclared),
        "chromiumUndeclaredInetCount": len(chromium_undeclared),
        "undeclaredInetConnects": undeclared_inet_events,
        "undeclaredExplicitInetSends": undeclared_explicit_sends,
        "linesNotRead": connects_out["linesNotRead"],
        "execPrograms": execs_out["programs"],
        "execLinesNotRead": exec_unparsed,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
