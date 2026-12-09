#!/usr/bin/env python3
"""The --max-turns probe record (syzygy-x0j4.25), derived from the tool's own output as kept verbatim by probe_max_turns.mjs.

Every figure is read again from the retained standard output, never copied from the probe's own summary: for a stream (.jsonl),
the model's messages (distinct message ids), its tool calls, the tool results returned to it, and the result's subtype and
num_turns; for a single JSON result, its subtype and num_turns. The launcher's report (end, turns) is the one probe.json kept.

Usage: python3 make_probe_record.py <evidence-dir>
where <evidence-dir> is docs/evidence/syzygy-x0j4-25; it writes <evidence-dir>/PROBE-RECORD.json.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

SETS = {
    # The launcher each set ran through: before the change, main's (one JSON result); after it, this bead's (the stream).
    "chain-haiku": {"launcher": "before", "task": "chain"},
    "parallel-haiku": {"launcher": "before", "task": "parallel"},
    "after-chain-haiku": {"launcher": "after", "task": "chain"},
    "after-parallel-haiku": {"launcher": "after", "task": "parallel"},
}
LAUNCHERS = {
    "before": {"commit": "2960bdab7944e3d47b2d1477c8df19638de2a06f", "outputFormat": "json",
               "how": "origin/main when the bead was started; the launcher printed one JSON result and recorded its num_turns as turns"},
    "after": {"commit": "3835b7fc224c0d57a93c9479c61b1bdc3bf49e84", "outputFormat": "stream-json",
              "how": "this bead's first commit: the launcher reads the stream and counts the model's turns itself"},
}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_stream(text: str) -> dict:
    events = [json.loads(line) for line in text.split("\n") if line.strip() != ""]
    ids: list[str] = []
    tool_calls = 0
    for event in events:
        if event.get("type") != "assistant":
            continue
        message = event.get("message") or {}
        if message.get("id") not in ids:
            ids.append(message.get("id"))
        tool_calls += sum(1 for part in message.get("content", []) if part.get("type") == "tool_use")
    tool_results = sum(
        1 for event in events if event.get("type") == "user"
        for part in (event.get("message") or {}).get("content", []) if isinstance(part, dict) and part.get("type") == "tool_result")
    results = [event for event in events if event.get("type") == "result"]
    if len(results) != 1:
        raise SystemExit(f"expected one result event, found {len(results)}")
    return {"modelMessages": len(ids), "toolCalls": tool_calls, "toolResults": tool_results,
            "subtype": results[0]["subtype"], "numTurns": results[0]["num_turns"]}


def read_result(text: str) -> dict:
    value = json.loads(text)
    return {"subtype": value["subtype"], "numTurns": value["num_turns"]}


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    root = Path(sys.argv[1])
    probes = []
    version = None
    for name, meta in SETS.items():
        directory = root / "probe-2026-12-09" / name
        summary = json.loads((directory / "probe.json").read_text())
        for key, probe in summary["probes"].items():
            raw = (directory / probe["stdoutFile"]).read_bytes()
            text = raw.decode("utf-8")
            stream = probe["stdoutFile"].endswith(".jsonl")
            figures = read_stream(text) if stream else read_result(text)
            via_runner = key.startswith("runner-")
            if via_runner:
                version = probe["version"] if version is None else version
                if probe["version"] != version:
                    raise SystemExit(f"{name}/{key}: tool version {probe['version']} is not {version}")
            probes.append({
                "set": name, "probe": key, "task": meta["task"], "maxTurns": probe["maxTurns"],
                "through": "the real launcher" if via_runner else "the same options with stream-json, started directly",
                "launcher": meta["launcher"] if via_runner else None,
                "stdout": f"probe-2026-12-09/{name}/{probe['stdoutFile']}", "stdoutSha256": sha256(raw),
                "exit": probe["exit"], **figures,
                **({"launcherReport": {"end": probe["report"]["end"], "turns": probe["report"]["turns"]}} if via_runner else {}),
                "wroteOut": sorted(probe["outWritten"]),
            })
    screening = json.loads((root / "probe-2026-12-09" / "SCREENING.json").read_text())
    removed: dict[str, int] = {}
    for entry in screening["files"]:
        for key, count in entry["removedMembers"].items():
            removed[key] = removed.get(key, 0) + count
    replaced = sum(entry["replacedPaths"] for entry in screening["files"])
    streams = [probe for probe in probes if "modelMessages" in probe]
    stopped = [probe for probe in streams if probe["subtype"] == "error_max_turns"]
    completed = [probe for probe in streams if probe["subtype"] == "success"]
    after = [probe for probe in probes if probe["launcher"] == "after"]
    record = {
        "title": "syzygy-x0j4.25: what --max-turns bounds and what num_turns counts, on the session tool as installed",
        "bead": "syzygy-x0j4.25",
        "subject": {"tool": "claude", "version": version, "model": "claude-haiku-5-5",
                    "launchers": LAUNCHERS},
        "tools": ["docs/evidence/syzygy-x0j4-25/tools/probe_max_turns.mjs", "docs/evidence/syzygy-x0j4-25/tools/retain_probe_outputs.mjs",
                  "docs/evidence/syzygy-x0j4-25/tools/make_probe_record.py"],
        "screening": "probe-2026-12-09/SCREENING.json: every output reduced and then screened under the declared policy before it "
                     f"was retained. The reduction removed rate_limit_info ({removed.get('rate_limit_info', 0)} members) and "
                     f"credential_expires_at ({removed.get('credential_expires_at', 0)}), which describe the account and not the probe, "
                     f"and replaced the probe's scratch directory, in any string, by {screening['replacedWith']} ({replaced} places); "
                     "nothing else changed, and each file's digest as the probe wrote it is kept beside its retained one. The "
                     "reduction applies from the review's corrections commit (5b879cce6ec401506f6c800ed66c37f06f933ae2) on: the "
                     "branch's earlier commits keep the unreduced streams, and stay reachable once it lands",
        "tasks": {
            "chain": "six files, each naming the next: one Read per model turn, each needing the last, then one Write",
            "parallel": "eight independent files the hand-over asks to be read at once, then one Write: few turns, many tool calls",
        },
        "probes": probes,
        "findings": [
            {"label": "Observed",
             "claim": "--max-turns is enforced by the tool: every stream stopped at its limit shows exactly that many model messages, "
                      "no request past it, the result error_max_turns, exit code 1 and nothing written",
             "holds": all(probe["modelMessages"] == probe["maxTurns"] and probe["exit"]["code"] == 1 and probe["wroteOut"] == []
                          for probe in stopped),
             "over": [f"{probe['set']}/{probe['probe']}" for probe in stopped]},
            {"label": "Observed",
             "claim": "num_turns is not the number of model turns: on a completed session it equals the tool results plus one, and at "
                      "the limit it is the limit plus one, whatever the tool calls",
             "holds": all(probe["numTurns"] == probe["toolResults"] + 1 for probe in completed)
             and all(probe["numTurns"] == probe["maxTurns"] + 1 for probe in stopped)
             and any(probe["numTurns"] != probe["modelMessages"] for probe in completed),
             "over": [f"{probe['set']}/{probe['probe']}" for probe in streams]},
            {"label": "Observed",
             "claim": "after the change the launcher records the model turns it counted, never more than the limit, and exactly the "
                      "limit where the session ended turn-limit",
             "holds": all(probe["launcherReport"]["turns"] <= probe["maxTurns"] for probe in after)
             and all(probe["launcherReport"]["turns"] == probe["maxTurns"] for probe in after if probe["launcherReport"]["end"] == "turn-limit"),
             "over": [f"{probe['set']}/{probe['probe']}" for probe in after]},
            {"label": "Inferred",
             "claim": "the count is shown only for what was probed: one model (claude-haiku-5-5) and two shapes of session (chain and "
                      "parallel), each run ending cleanly. A retry after a partial emit, a synthetic error message, or a compaction may "
                      "print a message under a new id the command would count as a turn, so a session could be stopped a turn early; "
                      "none of these was probed",
             "unprobed": ["other models", "a retry after a partial emit", "a synthetic error message", "a compaction"]},
            {"label": "Inferred",
             "claim": "the calibration coaches' turns of 18 to 28 above a limit of 15, each ended completed "
                      "(docs/evidence/syzygy-x0j4-5-2/, PR #1219), were num_turns counting parallel tool calls, not sessions past their limit: "
                      "no stream of those sessions was kept, so their model turns were never counted"},
        ],
    }
    (root / "PROBE-RECORD.json").write_text(json.dumps(record, indent=2) + "\n")
    for finding in record["findings"]:
        print(finding["label"], finding.get("holds"), finding["claim"][:90])
    return 0 if all(finding.get("holds", True) for finding in record["findings"]) else 1


if __name__ == "__main__":
    sys.exit(main())
