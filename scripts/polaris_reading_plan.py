#!/usr/bin/env python3
"""Suggest a Polaris reading order from admitted metadata and author-supplied support."""

from __future__ import annotations

import json
import sys
from typing import TypedDict


FIRST_PAGES = ("usage", "mechanism")
AUDIENCE_ORDER = {
    "newcomer": ("overview", "deep-dive", "map"),
    "maintainer": ("deep-dive", "map", "overview"),
    "operator": ("map", "deep-dive", "overview"),
}
QUESTION_REASONS = {
    "usage": "The author identified evidence for the reader's first useful action.",
    "mechanism": "The author identified evidence for an implementation decision that explains the result.",
    "overview": "The author identified a distinct purpose or boundary the reader needs for orientation.",
    "deep-dive": "The author identified a decision or trade-off worth tracing separately.",
    "map": "The author identified a supported relationship across admitted units for one reader task.",
}
SUPPORT_STATES = ("supported", "unknown", "withheld")


class Page(TypedDict):
    kind: str
    reason: str


class Plan(TypedDict):
    selected: list[Page]
    omitted: list[Page]


def count(value: object) -> int | None:
    if value is None or (type(value) is int and value >= 0):
        return value
    raise ValueError("File and unit counts must be nonnegative integers or null.")


def reading_plan(value: object) -> Plan:
    if not isinstance(value, dict) or value.keys() != {"fileCount", "unitCount", "audience", "support"}:
        raise ValueError("Supply fileCount, unitCount, audience and support only.")

    files = count(value["fileCount"])
    units = count(value["unitCount"])
    audience = value["audience"]
    if not isinstance(audience, str) or audience not in AUDIENCE_ORDER:
        raise ValueError("Use the newcomer, maintainer or operator audience.")

    support = value["support"]
    if not isinstance(support, dict) or support.keys() != QUESTION_REASONS.keys():
        raise ValueError("Supply one support state for each page kind.")
    if any(state not in SUPPORT_STATES for state in support.values()):
        raise ValueError("Use supported, unknown or withheld for each support state.")

    selected: list[Page] = []
    omitted: list[Page] = []
    for kind in (*FIRST_PAGES, *AUDIENCE_ORDER[audience]):
        state = support[kind]
        if state != "supported":
            reason = "Evidence is withheld." if state == "withheld" else "A distinct supported answer is unavailable."
            omitted.append({"kind": kind, "reason": reason})
        elif kind == "map" and (files is None or units is None):
            omitted.append({"kind": kind, "reason": "The admitted file or unit count is unknown."})
        elif kind == "map" and (files < 2 or units < 2):
            omitted.append({"kind": kind, "reason": "The admitted scope lacks multiple files and units to map."})
        else:
            selected.append({"kind": kind, "reason": QUESTION_REASONS[kind]})

    return {"selected": selected, "omitted": omitted}


def main() -> int:
    try:
        packet = sys.stdin.read(4097)
        if len(packet) > 4096:
            raise ValueError
        value = json.loads(packet)
    except (ValueError, RecursionError):
        print("Expected one UTF-8 JSON object.", file=sys.stderr)
        return 2
    try:
        plan = reading_plan(value)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps(plan, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
