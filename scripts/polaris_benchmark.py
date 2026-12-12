"""Offline operator arithmetic for docs/polaris-explanation/BENCHMARK.md."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

TASKS = ("prediction", "boundary", "transfer", "route", "change", "uncertainty")
MODES = ("site", "source")
ARMS = ("baseline", "assessed", "repair")


def digest(data):
    return hashlib.sha256(data).hexdigest()


class InvalidTrial(ValueError):
    """Only static diagnostic messages are safe to print."""


def require(condition, message):
    if not condition:
        raise InvalidTrial(message)


def unique_object(items):
    obj = dict(items)
    require(len(obj) == len(items), "duplicate field")
    return obj


def fields(obj, names):
    require(isinstance(obj, dict) and obj.keys() == set(names), "wrong field set")


def identity(value):
    require(isinstance(value, str) and re.fullmatch("[0-9a-f]{64}", value), "expected SHA-256")


def flag(value):
    require(value is None or type(value) is bool, "expected boolean or null")


def grades(row):
    require(isinstance(row, list) and len(row) == len(TASKS), "expected six task results")
    for pair in row:
        if pair is not None:
            require(isinstance(pair, list) and len(pair) == 2 and
                    all(type(g) is int and 0 <= g <= 2 for g in pair), "invalid grade pair")


def validate_arm(arm, name, admitted):
    keys = ["request", "admitted", "status", "artifact", "cost", *MODES]
    if name != "baseline":
        keys.extend(["draft", "assessment"])
    if name == "repair":
        keys.append("newTrustFailure")
    fields(arm, keys)
    identity(arm["request"])
    require(arm["admitted"] == admitted, "different admitted inputs")
    if name != "baseline":
        identity(arm["draft"])
        identity(arm["assessment"])
    if name == "repair":
        flag(arm["newTrustFailure"])
    cost = arm["cost"]
    require(cost is None or (type(cost) is int and cost >= 0), "invalid cost")
    status = arm["status"]
    require(status in ("usable", "disqualified", "unknown"), "invalid status")
    if arm["artifact"] is not None or status == "usable":
        identity(arm["artifact"])
    for mode in MODES:
        if status == "usable":
            grades(arm[mode])
        else:
            require(arm[mode] is None, "unexpected reader results")


def validate(trial):
    fields(trial, ["version", "kind", "manifest", "admitted", "verified", "comparable",
                   "controls", "blocks"])
    require(type(trial["version"]) is int and trial["version"] == 1, "unsupported version")
    require(trial["kind"] in ("synthetic", "recorded"), "invalid trial kind")
    identity(trial["manifest"])
    identity(trial["admitted"])
    flag(trial["verified"])
    flag(trial["comparable"])
    grades(trial["controls"])
    blocks = trial["blocks"]
    require(isinstance(blocks, list) and len(blocks) == 2, "expected two blocks")
    requests = set()
    artifacts = {}
    for index, block in enumerate(blocks, 1):
        fields(block, [*ARMS, "paired"])
        flag(block["paired"])
        for name in ARMS:
            arm = block[name]
            validate_arm(arm, name, trial["admitted"])
            if name != "repair":
                requests.add(arm["request"])
            artifact = arm["artifact"]
            if artifact is not None:
                readings = (arm["status"], arm["site"], arm["source"])
                prior, uses = artifacts.setdefault(artifact, (readings, []))
                require(prior == readings, "inconsistent reads for identical artifact")
                uses.append([index, name])
        for key in ("request", "draft", "assessment"):
            require(block["assessed"][key] == block["repair"][key], "unmatched checkpoint")
    require(len(requests) == 4, "repeated request")
    return [uses for _, uses in artifacts.values() if len(uses) > 1]


def conjunction(criteria):
    """A missing prerequisite leaves the affected conclusion open."""
    return None if None in criteria else all(criteria)


def summarize(row, passed):
    return {
        "grades": row,
        "graded": None if row is None else sum(pair is not None for pair in row),
        "disagreements": None if row is None else sum(
            1 for pair in row if pair is not None and pair[0] != pair[1]),
        "passes": None if passed is None else len(passed),
    }


def successes(arm, mode, eligible):
    if eligible is None or arm["status"] == "unknown":
        return None
    if arm["status"] == "disqualified":
        return set()
    row = dict(zip(TASKS, arm[mode]))
    if any(row[t] is None for t in eligible):
        return None
    return {t for t in eligible if row[t] == [2, 2]}


def measure(block, eligible):
    result = {"paired": block["paired"], "newTrustFailure": block["repair"]["newTrustFailure"]}
    for name in ARMS:
        arm = block[name]
        result[name] = {"status": arm["status"], "artifact": arm["artifact"]}
        for mode in MODES:
            result[name][mode] = summarize(arm[mode], successes(arm, mode, eligible))
    result["repairDelta"] = {}
    # A disqualification costs the request its passes, but nobody read that site.
    both_read = all(block[name]["status"] == "usable" for name in ("assessed", "repair"))
    for mode in MODES:
        before, after = [successes(block[name], mode, eligible) for name in ("assessed", "repair")]
        comparable = both_read and block["paired"] and before is not None and after is not None
        result["repairDelta"][mode] = {
            "gained": sorted(after - before) if comparable else None,
            "lost": sorted(before - after) if comparable else None,
        }
    return result


def spending(blocks, name):
    arms = [block[name] for block in blocks]
    statuses = [arm["status"] for arm in arms]
    costs = [arm["cost"] for arm in arms]
    if name == "repair":
        costs.extend(block["assessed"]["cost"] for block in blocks)
    usable = None if "unknown" in statuses else statuses.count("usable")
    total = None if None in costs else sum(costs)
    return {"total": total, "usable": usable, "requests": len(blocks),
            "perUsable": [total, usable] if usable and total is not None else None}


def within_cost(candidate, reference):
    if not candidate or not reference:
        return None
    # Compare fractions to 1.5 times the reference without floating-point rounding.
    return 2 * candidate[0] * reference[1] <= 3 * reference[0] * candidate[1]


def assessment_mode(blocks, mode, minimum):
    baseline = [b["baseline"][mode]["passes"] for b in blocks]
    assessed = [b["assessed"][mode]["passes"] for b in blocks]
    if None in baseline + assessed:
        return None
    return min(assessed) >= minimum and sum(assessed) >= sum(baseline)


def boundary_loss(block, eligible):
    if "boundary" not in eligible:
        return False
    losses = []
    for mode in MODES:
        old, new = [successes(block[name], mode, eligible) for name in ("baseline", "assessed")]
        if old is None or new is None:
            return None
        losses.append("boundary" in old - new)
    return any(losses)


def repair_mode(blocks, mode):
    if any(b[name][mode]["passes"] is None for b in blocks for name in ("assessed", "repair")):
        return None
    if any(block["repair"]["status"] == "disqualified" for block in blocks):
        return False
    deltas = [block["repairDelta"][mode] for block in blocks]
    return all(not d["lost"] and (mode == "source" or bool(d["gained"])) for d in deltas)


def comparison(modes, protection, economics):
    readers = conjunction([*modes.values(), protection])
    return {"modes": modes, "readers": readers, "economics": economics,
            "result": conjunction([readers, economics])}


def score(trial):
    reused = validate(trial)
    controls = dict(zip(TASKS, trial["controls"]))
    weak = [t for t in TASKS if controls[t] == [2, 2]]
    eligible = None if None in controls.values() else [t for t in TASKS if t not in weak]
    enough = (eligible is not None and len(eligible) >= 4 and "prediction" in eligible
              and ("boundary" in eligible or "transfer" in eligible))
    minimum = (3 * len(eligible) + 3) // 4 if enough else None
    raw = trial["blocks"]
    blocks = [measure(b, eligible) for b in raw]
    costs = {name: spending(raw, name) for name in ARMS}
    verified = trial["verified"] is True
    paired = verified and all(b["paired"] for b in raw)
    assessed = dict.fromkeys(MODES)
    repair = dict.fromkeys(MODES)
    veto = trust = None
    if verified and enough:
        assessed = {m: assessment_mode(blocks, m, minimum) for m in MODES}
        veto = conjunction([boundary_loss(b, eligible) for b in raw])
        if paired and costs["assessed"]["usable"] == 2:
            repair = {m: repair_mode(blocks, m) for m in MODES}
            failures = [b["repair"]["newTrustFailure"] for b in raw]
            if None not in failures and costs["repair"]["usable"] is not None:
                trust = not any(failures) and costs["repair"]["usable"] == 2
    prices = verified and trial["comparable"]
    first_cost = repair_cost = None
    if prices:
        first_cost = within_cost(costs["assessed"]["perUsable"], costs["baseline"]["perUsable"])
        if paired:
            repair_cost = within_cost(costs["repair"]["perUsable"], costs["assessed"]["perUsable"])
    return {
        "verified": trial["verified"], "comparable": trial["comparable"],
        "tasks": TASKS, "admitted": trial["admitted"],
        "kind": trial["kind"], "manifest": trial["manifest"], "humanUnderstanding": None,
        "controls": summarize(trial["controls"], None if eligible is None else weak),
        "weak": weak, "eligible": eligible, "minimum": minimum, "blocks": blocks,
        "reused": reused, "costs": costs, "boundaryVeto": veto,
        "assessed": comparison(assessed, None if veto is None else not veto, first_cost),
        "repair": comparison(repair, trust, repair_cost),
    }


def example():
    """Invented measurements, unrelated to any held-out subject or key."""
    admitted = digest(b"example admitted set")
    blocks = []
    for draw in ("one", "two"):
        block = {"paired": True}
        for name, cost, count in zip(ARMS, (100, 120, 30), (4, 5, 6)):
            request = draw + (" plain" if name == "baseline" else " polaris")
            row = [[2, 2]] * count + ([[2, 1]] if count == 5 else [[1, 1]] * (6 - count))
            arm = {"request": digest(request.encode()), "admitted": admitted,
                   "status": "usable", "artifact": digest((draw + name).encode()),
                   "cost": cost, "site": row, "source": row}
            if name != "baseline":
                arm.update(draft=digest((draw + " draft").encode()),
                           assessment=digest((draw + " assessment").encode()))
            if name == "repair":
                arm["newTrustFailure"] = False
            block[name] = arm
        blocks.append(block)
    return {"version": 1, "kind": "synthetic", "manifest": digest(b"example manifest"),
            "admitted": admitted, "verified": True, "comparable": True,
            "controls": [[0, 0]] * 6, "blocks": blocks}


def encoded(value):
    return (json.dumps(value, sort_keys=True, indent=2) + "\n").encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("example", help="print a synthetic trial")
    commands.add_parser("score", help="calculate a report").add_argument("trial", type=Path)
    replay = commands.add_parser("replay", help="compare a retained report byte for byte")
    replay.add_argument("trial", type=Path)
    replay.add_argument("report", type=Path)
    args = parser.parse_args()
    if args.command == "example":
        sys.stdout.buffer.write(encoded(example()))
        return 0
    try:
        data = args.trial.read_bytes()
        trial = json.loads(data.decode("utf-8"), object_pairs_hook=unique_object)
        report = score(trial)
        report.update(trialSha256=digest(data), calculatorSha256=digest(Path(__file__).read_bytes()))
        output = encoded(report)
        if args.command == "replay":
            if args.report.read_bytes() != output:
                print("report mismatch", file=sys.stderr)
                return 1
            print("report matches")
        else:
            sys.stdout.buffer.write(output)
    except InvalidTrial as exc:
        print(f"invalid trial: {exc}", file=sys.stderr)
        return 2
    except (OSError, ValueError, RecursionError):
        print("unreadable input or invalid JSON (see BENCHMARK.md)", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
