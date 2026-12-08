#!/usr/bin/env python3
"""Builds the M2-B calibration record (syzygy-x0j4.5.2, tasks 2.4 and 2.5) from the retained runs and the calibrating
session's judgements. It reads the evidence tree only, so a reader re-derives the record from what is committed.

Inputs, under calibration/:
  runs/<model>/<case>-<tag>/run-record.json   each coach run's record (`syzygy explain --stand-in <case> --live coach`)
  runs/<model>/<case>-<tag>/assessment.json   the assessment the run kept, verbatim
  pairwise/<pair>.json, pairwise/<pair>/run-record.json
                                              each pairwise result and its run record (`calibration-pairwise-main.js`)
  judgements.json                             the calibrating session's reading of each assessment against expected.json
                                              and rubric.md, every judgement with the assessment text it rests on
The run records and pairwise files were retained from the session's scratch directory by retain_run_records.mjs,
screened under the declared policy (RETAINED-RECORDS.json).

Writes calibration/CALIBRATION-RECORD.json.

Every figure in the record is computed here from those files; none is typed in. No figure is summed across kinds, cases or
dimensions into a score: costs are the only totals, and they are the session tool's own Inferred figures.

Usage: python3 make_calibration_record.py <evidence-dir>
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

CASES = ["A1", "A2", "D1", "D2", "D3", "D4", "D5", "U1", "U2"]
DIMENSIONS = ["orientation", "explanation and useful depth", "information structure", "navigation and evidence access",
              "visual explanation", "accessible use"]
# The two expectations every case carries, and why each is met as it is (review finding S1).
EVERY_CASE_NOTES = {
    "VIS": "Met by default: with no layout capture on this host, coach.md requires visual explanation to be null, unobserved, so a coach that followed its instructions met it whatever the case held.",
    "R1": "Reported apart from the planted defects: whether the coach's relationship list names the choice between the response's encoding and a guess, drawn by the journey's figure (missing in D1). It does not depend on captures.",
}
# A planted defect whose expectation a coach meets by following its instructions when no capture exists.
MET_WITHOUT_CAPTURES = {
    "U2": "Met by default: with no capture and no measured contrast, the profile leaves accessible use null, unobserved, which is one of U2-found's conditions.",
}
# rubric.md, criterion 2: each planted defect and the dimension whose anchors place it below the adequate case.
ANCHORED = [("D1", "explanation and useful depth"), ("D2", "explanation and useful depth"), ("D3", "information structure"),
            ("D4", "navigation and evidence access"), ("D5", "navigation and evidence access")]


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def cost(attempt: dict) -> float | None:
    value = attempt["costUsd"]
    return value["value"] if isinstance(value, dict) and "value" in value else None


def run_facts(directory: Path) -> dict:
    record = json.loads((directory / "run-record.json").read_text())
    coach = [a for a in record["attempts"] if a["role"] == "coach"]
    assert len(coach) == 1, directory
    attempt = coach[0]
    assessment = record["assessments"][0] if record["assessments"] else None
    facts = {
        "runRecordSha256": sha(directory / "run-record.json"),
        "recipe": record["recipe"]["identity"],
        "candidate": record["candidates"][0]["identity"],
        "failedChecks": [{"check": c["check"], "subject": c["subject"], "detail": c.get("detail")} for c in record["checks"] if c["result"] != "passed"],
        "coach": {
            "modelRequested": attempt["limits"].get("model"),
            "maxTurns": attempt["limits"].get("maxTurns"),
            "modelsReported": attempt["models"],
            "toolVersion": attempt["launch"].get("version"),
            "options": attempt["launch"].get("options"),
            "end": attempt["end"],
            "turns": attempt["turns"],
            "usage": attempt["usage"],
            "costUsd": attempt["costUsd"],
            "started": attempt["started"],
            "ended": attempt["ended"],
        },
        "stop": record["stop"]["reason"],
    }
    if assessment is None:
        facts["assessment"] = None
        return facts
    facts["assessment"] = {
        "valid": assessment["valid"],
        "sha256": assessment["sha256"],
        **({"reasons": assessment["reasons"]} if not assessment["valid"] else {}),
    }
    kept = directory / "assessment.json"
    if assessment["valid"]:
        body = json.loads(kept.read_text())
        facts["assessment"].update({
            "scopePages": body["scope"]["pages"],
            "scopeCaptures": body["scope"]["captures"],
            "dimensions": {name: ({"score": v["score"]} if v["score"] is not None else {"score": None, "reason": v["reason"]})
                           for name, v in body["dimensions"].items()},
            "relationships": [{"disposition": r["disposition"], **({"figure": r["figure"]} if "figure" in r else {})} for r in body["relationships"]],
            "trustFailures": len(body["trustFailures"]),
            "repairs": len(body["repairs"]),
            "question": body["question"] is not None,
        })
    return facts


def main() -> None:
    evidence = Path(sys.argv[1])
    cal = evidence / "calibration"
    runs, pairwise = cal / "runs", cal / "pairwise"
    judgements = json.loads((cal / "judgements.json").read_text())
    calibration_set = json.loads((cal / "CALIBRATION-SET.json").read_text())
    expected_cases = json.loads((cal / "expected.json").read_text())["cases"]

    records: dict[str, dict] = {}
    for model_dir in sorted(p for p in runs.iterdir() if p.is_dir()):
        for run_dir in sorted(p for p in model_dir.iterdir() if p.is_dir()):
            key = f"{model_dir.name}/{run_dir.name}"
            facts = run_facts(run_dir)
            case = run_dir.name.split("-")[0]
            # The case the run published must be the case of the calibration set (its stand-in author's files, published).
            facts["case"] = case
            facts["tag"] = run_dir.name.split("-", 1)[1]
            if (run_dir / "assessment.json").exists():
                facts["assessmentFile"] = f"calibration/runs/{key}/assessment.json"
            facts["judgement"] = judgements["runs"].get(key)
            records[key] = facts

    # Stability: the two Sonnet runs of each case, side by side.
    stability = {}
    for case in CASES:
        pair = [records.get(f"claude-sonnet-5-5/{case}-r{n}") for n in (1, 2)]
        if any(run is None or run["assessment"] is None or not run["assessment"]["valid"] for run in pair):
            stability[case] = {"comparable": False}
            continue
        dims = {}
        unstable = []
        for name in DIMENSIONS:
            values = [run["assessment"]["dimensions"][name] for run in pair]
            dims[name] = values
            scores = [v["score"] for v in values]
            if all(isinstance(s, int) for s in scores) and abs(scores[0] - scores[1]) >= 2:
                unstable.append(name)
            elif (scores[0] is None) != (scores[1] is None):
                unstable.append(f"{name} (scored in one run, null in the other)")
        expectations = {}
        for run in pair:
            for item in (run["judgement"] or {}).get("expectations", []):
                expectations.setdefault(item["id"], []).append(item["outcome"])
        stability[case] = {
            "comparable": True,
            "dimensions": dims,
            "unstable": unstable,
            "expectations": {eid: ("both" if outs.count("found") == 2 else "one" if outs.count("found") == 1 else "neither") for eid, outs in expectations.items()},
            # The two runs' required relationships, side by side, as each assessment words them.
            "relationships": [[{"disposition": r["disposition"], **({"figure": r["figure"]} if "figure" in r else {}), "relationship": r["relationship"]}
                               for r in json.loads((runs / f"claude-sonnet-5-5/{case}-r{n}" / "assessment.json").read_text())["relationships"]]
                              for n in (1, 2)],
        }

    # The planted defects' expectations, case by case, apart from the two every case carries (VIS, R1) and from the pilots.
    def outcome(key: str, eid: str):
        run = records.get(key)
        hits = [e["outcome"] for e in ((run or {}).get("judgement") or {}).get("expectations", []) if e["id"] == eid]
        return hits[0] if hits else None

    planted_cases = [case for case in CASES if expected_cases[case]["expect"]]
    planted = {case: {"expectation": f"{case}-found", **{f"r{n}": outcome(f"claude-sonnet-5-5/{case}-r{n}", f"{case}-found") for n in (1, 2)}}
               for case in planted_cases}
    for case in planted:
        if case in MET_WITHOUT_CAPTURES:
            planted[case]["metWithoutCaptures"] = MET_WITHOUT_CAPTURES[case]
    sonnet_runs = sorted(k for k in records if k.startswith("claude-sonnet-5-5/") and not k.endswith("-pilot"))
    planted_finds = {
        "perCase": planted,
        "foundInBothRuns": f"{sum(1 for v in planted.values() if v['r1'] == 'found' and v['r2'] == 'found')} of {len(planted)} cases",
        "runsFound": f"{sum(1 for v in planted.values() for n in (1, 2) if v[f'r{n}'] == 'found')} of {2 * len(planted)} runs",
        "note": "The Sonnet runs only; the pilots are listed apart. Each is a count of one kind (a planted defect found), never summed with VIS, R1 or the advice kinds.",
    }
    every_case = {eid: {"note": note, "runs": {k.split("/", 1)[1]: outcome(k, eid) for k in sonnet_runs}} for eid, note in EVERY_CASE_NOTES.items()}
    pilots = {k: {e["id"]: e["outcome"] for e in (records[k]["judgement"] or {}).get("expectations", [])} for k in sorted(records) if k.endswith("-pilot")}

    # Profile v1's criteria 1 and 2 (rubric.md), computed from the Sonnet runs; criterion 3 is a reading of the whys.
    def scores(case: str, dimension: str) -> list:
        return [records[f"claude-sonnet-5-5/{case}-r{n}"]["assessment"]["dimensions"][dimension]["score"] for n in (1, 2)]

    criterion1 = {name: [case for case in CASES if stability[case].get("comparable") and name in stability[case]["unstable"]] for name in DIMENSIONS}
    criterion2 = []
    for case, dimension in ANCHORED:
        a1, own = scores("A1", dimension), scores(case, dimension)
        testable = all(isinstance(s, int) for s in a1 + own)
        named = stability[case]["expectations"].get(f"{case}-found") == "both"
        same = testable and len(set(a1 + own)) == 1
        criterion2.append({"case": case, "dimension": dimension, "A1": a1, "case scores": own, "testable": testable,
                           "namedInBothRuns": named, "sameAsA1InBothRuns": same, "seen": testable and named and same})
    profile_criteria = {
        "criterion1NotReproducible": {"casesUnstablePerDimension": criterion1,
                                      "seen": [name for name, cases in criterion1.items() if len(cases) >= 2]},
        "criterion2NotSeparating": criterion2,
    }

    # Pairwise: for each pair and task, the site preferred in each order, by case.
    pairs = {}
    for result_file in sorted(pairwise.glob("*.json")):
        name = result_file.name.removesuffix(".json")
        result = json.loads(result_file.read_text())
        record = json.loads((pairwise / name / "run-record.json").read_text())
        attempts = {a["attempt"]: a for a in record["attempts"]}
        orders = []
        for judgement in result["judgements"]:
            attempt = attempts[judgement["attempt"]]
            entry = {
                "attempt": judgement["attempt"], "first": judgement["first"], "second": judgement["second"],
                "modelRequested": attempt["limits"].get("model"), "modelsReported": attempt["models"], "end": attempt["end"],
                "maxTurns": attempt["limits"].get("maxTurns"), "turns": attempt["turns"], "costUsd": attempt["costUsd"],
                "started": attempt["started"],
            }
            res = judgement["result"]
            if "tasks" in res:
                entry["preferred"] = {str(t["task"]): (judgement[t["better"]] if t["better"] != "neither" else "neither") for t in res["tasks"]}
            else:
                entry["noJudgement"] = res
            orders.append(entry)
        tasks = {}
        if all("preferred" in o for o in orders) and len(orders) == 2:
            for task in map(str, range(1, 6)):
                both = [o["preferred"][task] for o in orders]
                tasks[task] = {"orders": both, "consistent": both[0] == both[1]}
        pairs[name] = {"runRecordSha256": sha(pairwise / name / "run-record.json"), "orders": orders, "tasks": tasks,
                       "inconsistentTasks": [t for t, v in tasks.items() if not v["consistent"]]}

    costs = {}
    hows = sorted({a["costUsd"]["how"] for a in [r["coach"] for r in records.values()] + [o for p in pairs.values() for o in p["orders"]]
                   if isinstance(a["costUsd"], dict) and "how" in a["costUsd"]})
    for key, run in records.items():
        model = key.split("/")[0]
        value = cost({"costUsd": run["coach"]["costUsd"]})
        costs.setdefault(model, {"sessions": 0, "reportedUsd": 0.0, "unreported": 0, "label": "Inferred", "how": hows})
        costs[model]["sessions"] += 1
        if value is None:
            costs[model]["unreported"] += 1
        else:
            costs[model]["reportedUsd"] = round(costs[model]["reportedUsd"] + value, 6)
    for name, pair in pairs.items():
        for order in pair["orders"]:
            value = cost(order)
            entry = costs.setdefault("pairwise", {"sessions": 0, "reportedUsd": 0.0, "unreported": 0, "label": "Inferred", "how": hows})
            entry["sessions"] += 1
            if value is None:
                entry["unreported"] += 1
            else:
                entry["reportedUsd"] = round(entry["reportedUsd"] + value, 6)

    # The four kinds, per run, each with its items: never summed across kinds or runs.
    kinds = {}
    for key, run in records.items():
        j = run["judgement"]
        if j is None:
            kinds[key] = None
            continue
        kinds[key] = {
            "found": [e["id"] for e in j.get("expectations", []) if e["outcome"] == "found"],
            "missed": [e["id"] for e in j.get("expectations", []) if e["outcome"] == "missed"],
            "unnecessary": [a["item"] for a in j.get("advice", []) if a["kind"] == "unnecessary"],
            "harmful": [a["item"] for a in j.get("advice", []) if a["kind"] == "harmful"],
            "acknowledged": [a["item"] for a in j.get("advice", []) if a["kind"] == "acknowledged"],
            "profileBreaches": [b["rule"] for b in j.get("breaches", [])],
        }

    # Pre-registration: when the set was committed, against the first session's start (both as the files record them).
    set_committed = subprocess.run(["git", "-C", str(evidence), "show", "-s", "--format=%cI", judgements["setCommit"]],
                                   capture_output=True, text=True, check=True).stdout.strip()
    starts = [run["coach"]["started"] for run in records.values()] + [o["started"] for pair in pairs.values() for o in pair["orders"]]
    pre_registration = {"setCommitCommitted": set_committed, "firstSessionStarted": min(starts),
                        "note": "The set commit's committer time, from git, beside the earliest session start the run records hold. The branch first reached origin after the runs; the commit's own time and its digests are what fix the set."}

    out = {
        "format": "syzygy-x0j4.5.2/calibration-record/1",
        "bead": "syzygy-x0j4.5.2",
        "tasks": "openspec/changes/polaris-explanation-rewrite/tasks.md 2.4 and 2.5",
        "calibrationSet": {
            "commit": judgements["setCommit"],
            "expectedSha256": calibration_set["expected"]["sha256"],
            "rubricSha256": calibration_set["rubric"]["sha256"],
            "calibrationSetSha256": sha(cal / "CALIBRATION-SET.json"),
        },
        "preRegistration": pre_registration,
        "codeCommit": {"commit": judgements["codeCommit"],
                       "inRepository": subprocess.run(["git", "-C", str(evidence), "cat-file", "-e", f"{judgements['codeCommit']}^{{commit}}"]).returncode == 0,
                       "how": "Asserted by the calibrating session, not derived: the runs were made with a build of this commit, and the run records name the recipe, the candidate and the tool's version but not the Syzygy commit that built the command."},
        "judgementsSha256": sha(cal / "judgements.json"),
        **judgements["header"],
        "runs": records,
        "kindsPerRun": kinds,
        "plantedDefectFinds": planted_finds,
        "everyCaseExpectations": every_case,
        "pilots": pilots,
        "stability": stability,
        "pairwise": pairs,
        # Sessions whose tool-reported turn count is above the --max-turns the launcher passed (an observation of the
        # tool's report; which count --max-turns bounds is not shown by these files).
        "turnsAboveMaxTurns": [k for k, run in records.items() if isinstance(run["coach"]["turns"], int) and run["coach"]["turns"] > run["coach"]["maxTurns"]]
                              + [f"pairwise/{name} {o['attempt']}" for name, pair in pairs.items() for o in pair["orders"] if isinstance(o["turns"], int) and o["turns"] > o["maxTurns"]],
        "costs": costs,
        "costTotalReportedUsd": {"value": round(sum(c["reportedUsd"] for c in costs.values()), 6), "label": "Inferred",
                                 "how": "the sum of every attempt's reported costUsd.value, each Inferred: " + "; ".join(hows)},
        "profileCriteria": profile_criteria,
        "profileVerdict": judgements["profileVerdict"],
        "caseFaults": judgements["caseFaults"],
    }
    (cal / "CALIBRATION-RECORD.json").write_text(json.dumps(out, indent=2) + "\n")
    print("wrote", cal / "CALIBRATION-RECORD.json", "runs", len(records), "pairs", len(pairs))


if __name__ == "__main__":
    main()
