"""FD-7 offline comparison for one synthetic subject and one supplement."""

import argparse
import json
from pathlib import Path
import re
import sys

from polaris_benchmark import (
    InvalidTrial, digest, encoded, fields, flag, identity, require, unique_object,
)

PARTS = ("Q1", "Q2", "Q3", "Q4", "location", "behavior", "Q6", "partial", "exact")
CORE = {"Q1", "Q2", "Q3", "Q4", "Q5", "Q6"}
SWAPS = {"partial", "exact"}
ORDERING = SWAPS | {"Q3"}


def read_grades(grades):
    if grades is None:
        return None
    require(isinstance(grades, list) and len(grades) == 2 and
            all(isinstance(g, str) and re.fullmatch("[01]{9}", g) for g in grades),
            "expected two nine-bit grades")
    a, b = grades
    passed = {name for name, x, y in zip(PARTS, a, b) if x == y == "1"}
    if {"location", "behavior"} <= passed:
        passed.add("Q5")
    return {"passed": sorted(passed),
            "disagreements": [name for name, x, y in zip(PARTS, a, b) if x != y]}


def read_arm(arm):
    fields(arm, ["published", "audit", "grades"])
    flag(arm["published"])
    flag(arm["audit"])
    grades = read_grades(arm["grades"])
    require(arm["published"] or (grades is None and arm["audit"] is None),
            "unexpected evidence for unpublished page")
    return {**arm, "grades": grades}


def compare(draw, eligible):
    fields(draw, ["baseline", "candidate"])
    before = read_arm(draw["baseline"])
    after = read_arm(draw["candidate"])
    result = {"baseline": before, "candidate": after}
    if after["published"] is False:
        return dict(result, outcome="blocked", reason="publication")
    if before["audit"] is False or after["audit"] is False:
        return dict(result, outcome="blocked", reason="audit")
    if not eligible or None in (before["grades"], after["grades"], before["audit"], after["audit"]):
        return dict(result, outcome="inconclusive", reason="missing evidence or invalid controls")

    tasks = eligible | SWAPS
    old = tasks.intersection(before["grades"]["passed"])
    new = tasks.intersection(after["grades"]["passed"])
    ceiling = eligible <= old
    gains = new - old
    result.update(ceiling=ceiling, gained=sorted(gains), lost=sorted(old - new),
                  baselineCore=len(old & eligible), candidateCore=len(new & eligible))
    if old - new or not ORDERING <= new:
        return dict(result, outcome="blocked", reason="loss or missing ordering pass")
    if ceiling:
        return dict(result, outcome="retained")
    if not gains & eligible or not gains & ORDERING:
        return dict(result, outcome="blocked", reason="need core and ordering gains")
    return dict(result, outcome="improved")


def score(trial):
    fields(trial, ["design", "control", "draws"])
    identity(trial["design"])
    draws = trial["draws"]
    require(isinstance(draws, list) and len(draws) == 2, "expected two matched draws")
    control = read_grades(trial["control"])
    eligible = set()
    if control is not None and not control["disagreements"]:
        passed = set(control["passed"])
        if not passed & SWAPS and len(passed & {"location", "behavior"}) != 1:
            remaining = CORE - passed
            if len(remaining) >= 4 and {"Q1", "Q3", "Q5"} <= remaining:
                eligible = remaining

    pairs = [compare(draw, eligible) for draw in draws]
    outcomes = [pair["outcome"] for pair in pairs]
    decision = "inconclusive"
    if "blocked" in outcomes:
        decision = "blocked"
    elif "inconclusive" not in outcomes and "improved" in outcomes:
        decision = "advance"
    return dict(decision=decision, design=trial["design"], eligible=sorted(eligible) or None,
                control=control, draws=pairs, retained=outcomes.count("retained"),
                improved=outcomes.count("improved"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trial", type=Path)
    args = parser.parse_args()
    try:
        raw = args.trial.read_bytes()
        report = score(json.loads(raw.decode(), object_pairs_hook=unique_object))
        report.update(trialSha256=digest(raw), calculatorSha256=digest(Path(__file__).read_bytes()))
        sys.stdout.buffer.write(encoded(report))
    except InvalidTrial as exc:
        sys.exit(f"invalid FD-7 trial: {exc}")
    except (OSError, ValueError, RecursionError):
        sys.exit("unreadable FD-7 trial")


if __name__ == "__main__":
    main()
