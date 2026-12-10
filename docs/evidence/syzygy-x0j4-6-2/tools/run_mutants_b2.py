#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.6.2, part B2 (A-469): the loop's Decide, the ordered keep rule, the escalation on the way to a
round, a repaired candidate published and assessed once, the kept candidate's site published, the stand-in's per-attempt
recordings and a new commit's new lineage (PEX-REQ-050, 051, 053). Each mutant is observed through the test file that states the
property: the core's `rounds.test.ts` for Decide and the comparison, the conformance files for the command.

It runs B1's machinery (`run_mutants.py` beside it: each mutant replaces one fragment that must occur exactly once, runs the test
file, records the outcome and restores the file byte for byte; a run reporting zero tests counts as survived; the unmutated
selection runs twice and must agree) over this file's list, and writes the record under this part's title and tool.

Usage, from the repository root of a clean checkout at the commit to record:
  MUTANT_TMP_ROOT=/tmp/m-62 python3 docs/evidence/syzygy-x0j4-6-2/tools/run_mutants_b2.py --out <record.json>
    [--only <id,id,...>] [--with-b1 [--b1-only <B1 id,...>]] [--review]

`--only` runs the named mutants alone. `--with-b1` adds B1's mutants (`run_mutants.py`), whose subjects B2 and the merges of
main edited: each as B1 wrote it (skipping any id already in `MUTANTS`, such as `F5-escalation-not-fitting-ignored`, which now
runs on `coach-step.ts` alongside `F5b-escalation-not-fitting-ignored` on `loop-step.ts`), with F6 and S6 (rewritten by B2)
and F1 and F2 (rewritten by F5) retargeted at the lines that now hold the same decision (`B1_RETARGETED`). `--review` is
accepted for compatibility; all B2 and review-repair mutants are included in `MUTANTS` by default so the documented invocation
runs cleanly without `--only`. `--b1-only` limits `--with-b1` to the B1 mutants named (by B1's ids).

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_mutants as base  # noqa: E402

T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
T051 = ("integration", "apps/syzygy/src/explain/pex-req-051.test.ts")
T053 = ("integration", "apps/syzygy/src/explain/pex-req-053.test.ts")
TROUNDS = ("unit", "packages/polaris-explanation/src/rounds.test.ts")
TLOOP = ("unit", "packages/polaris-explanation/src/loop.test.ts")
ROUNDS = "packages/polaris-explanation/src/rounds.ts"
LOOP = "packages/polaris-explanation/src/loop.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
COACH = "packages/polaris-explanation/src/coach.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"
RUN_RECORD = "packages/polaris-explanation/src/run-record.ts"
SHELL = "packages/polaris-explanation/src/shell-pages.ts"
COACH_STEP = "apps/syzygy/src/explain/coach-step.ts"
LOOP_STEP = "apps/syzygy/src/explain/loop-step.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"

MUTANTS = [
    # PEX-REQ-050: at most two rounds, one escalation, asked only on the way to a round.
    ("R1-a-third-round", "PEX-REQ-050", "the loop starts a round past the recipe's bound", ROUNDS,
     "  if (record.rounds.length >= rounds) {", "  if (record.rounds.length > rounds) {", T050),
    ("R2-rounds-uncapped", "PEX-REQ-050", "a recipe asking for more than two rounds gets them", ROUNDS,
     "export const MOST_ROUNDS = 2;", "export const MOST_ROUNDS = 3;", TROUNDS),
    ("R3-a-second-escalation", "PEX-REQ-050", "the run escalates again in a later round", COACH,
     "  if (record.escalations.length >= allowed || record.escalations.length > 0) return undefined;",
     "  if (false) return undefined;", T050),
    ("R4-escalation-without-a-round", "PEX-REQ-050", "the escalation is asked though no repair attempt can start", ROUNDS,
     "  if (!repairStep) {", "  if (false) {", T050),
    # PEX-REQ-051: Decide ends the loop.
    ("D1-round-for-an-unassessed-kept", "PEX-REQ-051", "a round starts for a kept candidate with no valid assessment", ROUNDS,
     "  if (assessment === undefined || !assessment.valid) {", "  if (assessment === undefined) {", T051),
    ("D2-not-kept-goes-on", "PEX-REQ-051", "the loop goes on after a round whose candidate was not kept", ROUNDS,
     "  if (last !== undefined && last.comparison?.laterKept !== true) {", "  if (false) {", T051),
    ("D3-no-repairs-goes-on", "PEX-REQ-051", "the loop goes on when the kept candidate's assessment names no repair", ROUNDS,
     "  if (assessment.repairs.length === 0) return end(", "  if (false) return end(", T051),
    # PEX-REQ-051: the ordered comparison, each step.
    ("K1-assessed-step-gone", "PEX-REQ-051", "a later candidate with no valid assessment is compared on its trust and kept", ROUNDS,
     "  if (laterAssessment === undefined || !laterAssessment.valid || keptAssessment === undefined || !keptAssessment.valid) {",
     "  if (laterAssessment === undefined || keptAssessment === undefined || !keptAssessment.valid) {", T051),
    ("K2-more-trust-failures-ignored", "PEX-REQ-051", "a later candidate with a new failed reference is kept on its scores", ROUNDS,
     "  if (more.length > 0) return", "  if (false) return", T051),
    ("K3-fewer-trust-failures-ignored", "PEX-REQ-051", "a later candidate with fewer trust failures is judged on its scores", ROUNDS,
     "  if (fewer.length > 0) return", "  if (false) return", T051),
    ("K4-reported-not-counted", "PEX-REQ-051", "the coach's reported trust failures are not counted", ROUNDS,
     "    counts.filter((count) => count.class === name).reduce((sum, count) => sum + classFailures(count), 0);",
     "    counts.filter((count) => count.class === name).reduce((sum, count) => sum + count.found, 0);", TROUNDS),
    ("K5-lost-relationship-ignored", "PEX-REQ-051", "a later candidate that stops drawing a relationship is judged on its scores", ROUNDS,
     "  if (lacks.length > 0) return", "  if (false) return", TROUNDS),
    ("K6-added-relationship-ignored", "PEX-REQ-051", "a later candidate that draws more is judged on its scores", ROUNDS,
     "  if (adds.length > 0) return", "  if (false) return", TROUNDS),
    ("K7-lower-dimension-ignored", "PEX-REQ-051", "a later candidate lower on one dimension and higher on another is kept", ROUNDS,
     "  if (worse.length > 0) return", "  if (false) return", TROUNDS),
    ("K8-null-not-lower", "PEX-REQ-051", "a dimension the kept one scored and the later one left null is not lower", ROUNDS,
     "    return before !== null && (after === null || after < before);", "    return before !== null && after !== null && after < before;", TROUNDS),
    ("K9-equal-is-kept", "PEX-REQ-051", "a later candidate equal on every step is kept: newer wins", ROUNDS,
     "  return decided('dimensions', false, equal,", "  return decided('dimensions', true, equal,", T051),
    ("K10-comparison-ignored", "PEX-REQ-051", "the round's candidate replaces the kept one whatever the comparison says", LOOP_STEP,
     "comparison.laterKept ? { keptCandidate: published.candidate } : {}", "{ keptCandidate: published.candidate }", T051),
    # PEX-REQ-051: the kept candidate's site is the one published, and the stop names the loop's end.
    ("P1-latest-site-published", "PEX-REQ-051", "the last candidate's site is published, kept or not", COMMAND,
     "  const kept = keptIdentity === null ? undefined : staged.get(keptIdentity);", "  const kept = [...staged.values()].at(-1);", T051),
    ("P2-shell-for-the-first", "PEX-REQ-051", "the manifest names the first candidate when a later one is kept", SHELL,
     "  record.candidates.find((entry) => entry.identity === (identity ?? record.keptCandidate));",
     "  record.candidates.find((entry) => entry.identity === (identity ?? record.candidates[0]?.identity));", T051),
    ("P3-stop-silent-on-the-loop", "PEX-REQ-051", "the stop's detail does not say why the loop ended", STOP,
     "`the loop ended: ${record.loop.detail}`", "'the loop ended'", T050),
    # The loop's mechanics: an unchanged repair is not assessed again; a stand-in recording is found by attempt first.
    ("L1-unchanged-reassessed", "PEX-REQ-051", "a repaired result equal to a published candidate is assessed a second time", LOOP_STEP,
     "  if (!current().assessments.some((entry) => entry.candidate === published.candidate)) {", "  if (true) {", T050),
    ("L2-recording-by-role-only", "PEX-REQ-051", "the stand-in's per-attempt recordings are not read", RUNNER,
     "  return attempt !== role && await isDirectory(path.join(standIn, attempt)) ? attempt : role;", "  return role;", T051),
    # PEX-REQ-053: a new commit's candidates form a new lineage.
    ("N1-identity-without-the-commit", "PEX-REQ-053", "a candidate's identity is the same at two commits", PUBLICATION,
     "  return sha256(`polaris-explanation/candidate/1\\n${commit}\\n", "  return sha256(`polaris-explanation/candidate/1\\n\\n", T053),
    # Repairs of the reviews of #1239.
    ("V1-found-and-reported-summed", "PEX-REQ-051", "a failure a check found and the coach also reported counts twice (F1)", ROUNDS,
     "    counts.filter((count) => count.class === name).reduce((sum, count) => sum + classFailures(count), 0);",
     "    counts.filter((count) => count.class === name).reduce((sum, count) => sum + count.found + count.reported, 0);", TROUNDS),
    ("V2-match-not-one-to-one", "PEX-REQ-051", "one found failure matches every report of its subject (F1)", ROUNDS,
     "        unmatched.splice(at, 1);", "        void at;", TROUNDS),
    ("V3-repeat-recorded-again", "PEX-REQ-051", "a repaired result equal to a published candidate is recorded a second time (F2)", COMMAND,
     "  if (known !== undefined) return known;", "  void known;", T050),
    ("V4-round-1-recording-for-every-round", "PEX-REQ-051", "every round asks the stand-in for repair-1's recording (F3)", LOOP_STEP,
     "launcher.recorded('repair', repairAttempt(next))", "launcher.recorded('repair', repairAttempt(1))", T050),
    ("V5-escalation-before-the-repair-fits", "PEX-REQ-050", "the escalation is sent though the repair after it cannot fit (F5)", LOOP_STEP,
     "  if (room !== undefined) return room;", "  void room;", T050),
    ("V6-escalation-room-alone", "PEX-REQ-050", "the escalation's room is checked without the repair after it (F5)", LOOP_STEP,
     "withinBudget(run, settings, 'escalation', 'repair')", "withinBudget(run, settings, 'escalation')", T050),
    ("V7-next-step-ceiling-ignored", "PEX-REQ-050", "stepFits ignores the ceiling of the step after (F5)", LOOP,
     "  if (ceiling + after > remaining) {", "  if (ceiling > remaining) {", TLOOP),
    # Both F5 (escalation overrun in coach-step.ts) and F5b (not-fitting round entry in loop-step.ts) are reachable and tested.
    ("F5-escalation-not-fitting-ignored", "PEX-REQ-050", "an escalation attempt that overruns the budget is passed over and the round goes on to repair", COACH_STEP,
     "  if ('exhausted' in asked) return { exhausted: asked.exhausted };", "  if ('exhausted' in asked) return {};", T050),
    ("F5b-escalation-not-fitting-ignored", "PEX-REQ-050", "a round whose escalation and repair do not fit is passed over and the run stops by the later rows", LOOP_STEP,
     "  if (room !== undefined) return room;", "  if (room !== undefined) return {};", T050),
    ("V8-withheld-dropped-from-identity", "PEX-REQ-051", "withheld items are left out of candidateIdentity, so a clean repair collides with a withheld-name candidate", PUBLICATION,
     "  const candidate = candidateIdentity(input.commit, input.recipeIdentity, input.authored, input.withheld);",
     "  const candidate = candidateIdentity(input.commit, input.recipeIdentity, input.authored);", T051),
    ("V9-round-open-not-closed", "PEX-REQ-052", "closeUnreached leaves ROUND_OPEN unclosed on a round stopped mid-round", RUN_RECORD,
     "    rounds: record.rounds.map((entry) => (isUnknown(entry.candidate) && entry.candidate.unknown === ROUND_OPEN",
     "    rounds: record.rounds.map((entry) => (false && isUnknown(entry.candidate) && entry.candidate.unknown === ROUND_OPEN", T050),
    ("V10-repair-room-not-checked-before-round", "PEX-REQ-050", "an unstarted round is appended to rounds when repair does not fit", LOOP_STEP,
     "    : withinBudget(run, settings, 'repair');", "    : undefined;", T050),
    ("V11-repair-overrun-ignored", "PEX-REQ-050", "a repair attempt that overruns the budget still has its output published", LOOP_STEP,
     "  if ('blocked' in repaired || 'exhausted' in repaired) return repaired;", "  if ('blocked' in repaired) return repaired;", T050),
]


# B1's mutants whose lines B2 or F5 rewrote, at the lines that now make the same decision.
# B1's F5 stays on coach-step.ts (above in MUTANTS, killed by the escalation-overrun test) beside F5b on loop-step.ts.
B1_RETARGETED = {
    "F6-author-not-fitting-falls-through": ("F6b-author-not-fitting-falls-through", "PEX-REQ-050",
        "the command publishes and assesses after the author step did not fit", COMMAND,
        "      if (ended.blocked === undefined && ended.exhausted === undefined) {", "      if (ended.blocked === undefined) {",
        ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")),
    # The review's F5 gave `stepFits` the step after: F1 and F2 at the line that now compares the ceilings with what remains.
    "F1-charges-ignored": ("F1b-charges-ignored", "PEX-REQ-050",
        "a step's ceiling is compared with the whole budget, not with what remains", "packages/polaris-explanation/src/loop.ts",
        "  const remaining = budget.limit - sum.charged;\n  if (ceiling + after > remaining) {",
        "  const remaining = budget.limit - sum.charged;\n  if (ceiling + after > budget.limit) {",
        ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")),
    "F2-exact-fit-refused": ("F2b-exact-fit-refused", "PEX-REQ-050",
        "a step whose ceiling equals what remains is not started", "packages/polaris-explanation/src/loop.ts",
        "  if (ceiling + after > remaining) {", "  if (ceiling + after >= remaining) {",
        ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")),
    "S6-no-coach-below-budget": ("S6b-no-coach-below-budget", "PEX-REQ-051",
        "a run with no coach and a step that did not fit stops budget exhausted", STOP,
        "  if (coachless !== undefined && inputs.noCoach !== undefined) return",
        "  if (coachless !== undefined && inputs.noCoach !== undefined && inputs.exhausted === undefined) return",
        ("unit", "packages/polaris-explanation/src/stop.test.ts")),
}


def main() -> int:
    argv = sys.argv[1:]
    only: set[str] | None = None
    with_b1 = False
    b1_only: set[str] | None = None
    rest: list[str] = []
    at = 0
    while at < len(argv):
        if argv[at] == "--only" and at + 1 < len(argv):
            only = set(argv[at + 1].split(","))
            at += 2
            continue
        if argv[at] == "--with-b1":
            with_b1 = True
        elif argv[at] == "--b1-only" and at + 1 < len(argv):
            b1_only = set(argv[at + 1].split(","))
            at += 2
            continue
        elif argv[at] == "--review":
            # Compatibility flag: review-repair mutants are part of MUTANTS by default.
            pass
        else:
            rest.append(argv[at])
        at += 1
    sys.argv[1:] = rest
    chosen = [mutant for mutant in MUTANTS if only is None or mutant[0] in only]
    if with_b1:
        seen_ids = {mutant[0] for mutant in chosen}
        for mutant in list(base.MUTANTS):
            if b1_only is not None and mutant[0] not in b1_only:
                continue
            target = B1_RETARGETED.get(mutant[0], mutant)
            if target[0] not in seen_ids:
                chosen.append(target)
                seen_ids.add(target[0])
    base.MUTANTS[:] = chosen
    out = None
    for at, arg in enumerate(rest):
        if arg == "--out" and at + 1 < len(rest):
            out = rest[at + 1]
    status = base.main()
    if out is not None and Path(out).exists():
        record = json.loads(Path(out).read_text())
        record["title"] = ("syzygy-x0j4.6.2 B2 rule-6 mutants: Decide, the ordered keep rule, the escalation on the way to a round, "
                           "the kept candidate's site, the stand-in's recordings and a new commit's lineage")
        record["tool"] = "docs/evidence/syzygy-x0j4-6-2/tools/run_mutants_b2.py (over run_mutants.py's machinery)"
        record["arguments"] = argv
        Path(out).write_text(json.dumps(record, indent=2) + "\n")
    return status


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(base.RUN_ROOT, ignore_errors=True)
    sys.exit(status)
