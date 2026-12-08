#!/usr/bin/env python3
"""Writes the syzygy-x0j4.5.1 (PEX M2-A) evidence record from the tree and the mutation record (AC-11).

Every digest is computed here from the files at the named commit's checkout, and every count is read from the mutation record;
the prose fields are this package's statements, labelled where they are inferences.

Usage, from the repository root of a clean checkout:
  python3 docs/evidence/syzygy-x0j4-5-1/tools/make_evidence.py --gates <gates.json> --out docs/evidence/syzygy-x0j4-5-1/m2a-evidence-2026-12-08.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MUTANTS = "docs/evidence/syzygy-x0j4-5-1/mutants-2026-12-08.json"
TESTS = [
    "apps/syzygy/src/explain/pex-req-040.test.ts",
    "apps/syzygy/src/explain/pex-req-041.test.ts",
    "apps/syzygy/src/explain/pex-req-042.test.ts",
    "apps/syzygy/src/explain/assessment-fixtures.testkit.ts",
]
SUBJECT = [
    "packages/polaris-explanation/src/assessment.ts",
    "packages/polaris-explanation/src/run-record.ts",
    "packages/polaris-explanation/src/stop.ts",
    "packages/polaris-explanation/src/index.ts",
    "apps/syzygy/src/explain/command.ts",
]


def digest(path: str) -> str:
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--gates", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    mutants = json.loads((ROOT / MUTANTS).read_text())
    falsifiers: dict[str, list[dict]] = {}
    for entry in mutants["mutants"]:
        falsifiers.setdefault(entry["requirement"], []).append({"falsifier": entry["falsifier"], "mutant": entry["id"], "outcome": entry["outcome"]})
    record = {
        "title": "PEX M2-A: assessment intake, scorecard validity and the repair hand-over",
        "bead": "syzygy-x0j4.5.1",
        "tasks": ["2.1", "2.2", "2.3"],
        "specification": "openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md (polaris-explanation 0.2.0, A-444; design as amended by A-445)",
        "commit": subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip(),
        "subject": SUBJECT,
        "subjectSha256": {path: digest(path) for path in SUBJECT},
        "testFilesSha256": {path: digest(path) for path in TESTS},
        "mutationRecord": {
            "path": MUTANTS, "commit": mutants["commit"], "killed": mutants["killed"], "survived": mutants["survived"], "of": mutants["of"],
            "unmutatedRunsGreen": mutants["unmutatedRunsGreen"], "unmutatedRunsIdentical": mutants["unmutatedRunsIdentical"],
        },
        "falsifiersByRequirement": falsifiers,
        "assessmentShape": "polaris-explanation/assessment/1, defined in the header of packages/polaris-explanation/src/assessment.ts: format, scope {pages, captures}, dimensions (one per recipe dimension: {score 0..4} or {score null, reason unobserved|not-applicable}, optional why), relationships (drawn with a figure, or missing), trustFailures {class, subject, detail}, repairs (seven parts), question (null or text). Task 2.6 writes coach.md against it.",
        "decisions": [
            "The coach does not name the candidate in assessment.json: the capability records the identity of the one candidate it handed the coach, so an assessment cannot be reported as another's (PEX-REQ-041).",
            "An invalid assessment is recorded by the digest of what was returned, every defect found as a reason, and its scope only when that part was well formed; none of its scores, lists or repairs is copied into the record, since a copy of a total would put a cross-dimension figure in the record (PEX-REQ-040).",
            "The run's required relationships, for the not-applicable rule, are those listed by earlier valid assessments of the run and by the assessment being judged.",
            "At most three repairs, or fewer where the settings' repairsPerRound is lower; the settings cannot raise the requirement's three.",
            "A coach result handed in with --stand-in (coach/out/assessment.json) is read only as a regular file of at most 1 MiB, and screened as generated text before it is judged; a withheld one is an invalid assessment and its redaction is recorded. A stand-in with no coach/ directory runs no coach step, as before.",
            "With an assessment, a run's stop is decided at once, since this version has no repair step: recipe defect for an invalid assessment, a check not run, or a failed shell-constructs check (the shell's own); ready within inspected scope when no check on the candidate failed, the scope holds every page of the primary reading route, every listed relationship is drawn, and no trust failure is known from a check or the coach; plateau otherwise, naming what is not met. The full ordered keep rule and the loop are task 3. (#1214 review S2; A-452 (3).)",
            "An invalid assessment's reasons name each defect by its position and kind and quote only names the capability owns (the six dimensions, the fields): no key, score, reason, relationship, figure, place or page the coach wrote is copied into a reason, so a total spelled into one reaches neither the record nor the output (#1214 review B1; A-452 (1)).",
            "An assessment.json naming one member twice in an object is invalid, names compared as JSON reads them, since JSON.parse would keep the last silently (#1214 review S1; A-452 (2)).",
            "Visual explanation, for the not-applicable rule, is found by its name, so the settings may list the six dimensions in any order (#1214 review S3; A-452 (4)).",
            "The repair hand-over is built from the run record (repairHandOver): the repairs, the coach's lists unchanged, and apart from them the capability's check results and trust failures for the candidate. No step sends it yet; the repair step of task 3 places it in the author's working directory.",
        ],
        "notChecked": [
            "The repair round of PEX-REQ-041's case and the predecessor of PEX-REQ-040's sixth case need two candidates in one run, which only the loop (task 3) makes: both are tested by the core's intake over a record holding two candidates, the same function the command calls, not through the command.",
            "PEX-REQ-040's scenario says the relationship of a deleted figure is 'listed as missing': the invalid assessment is recorded without its lists, so the record does not list it; PEX-REQ-032's per-candidate relationship dispositions (Unknown, not assessed for this candidate, which counts as not drawn) are not built here.",
            "What is handed to the author is observed as the hand-over the core builds from the run's record, not in an author's working directory: no repair step sends it yet.",
            "The ready decision is tested for one run that stops ready and runs that stop plateau or recipe defect; a check recorded as not run, which also stops recipe defect, is not driven by a test here.",
            "No coach session is started: the coach's packet and the session that is sent it are task 2.7 (M2-B). The real launcher's runs are unchanged.",
        ],
        "reviewCorrections": "The #1214 review at 101ee25af returned CORRECTIONS: B1, S1, S2 and S3 are fixed at 8f8f6fc45 with tests and one mutant each (E1 to E5; S2 has two, the failed check and the shell's own); S4 is carried to syzygy-x0j4.6.1; the direct-core tests stay an interim, carried to syzygy-x0j4.6.2. Adopted as A-452.",
        "recoveredFromPolarisV1Final": "nothing",
        "gates": json.loads(Path(args.gates).read_text()),
    }
    Path(args.out).write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
