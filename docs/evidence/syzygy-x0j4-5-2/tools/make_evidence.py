#!/usr/bin/env python3
"""Writes the syzygy-x0j4.5.2 (PEX M2-B part 1) evidence record from the tree and the mutation record (AC-11).

Every digest is computed here from the files at the named commit's checkout, and every count is read from the mutation record;
the prose fields are this package's statements, labelled where they are inferences.

Usage, from the repository root of a clean checkout:
  python3 docs/evidence/syzygy-x0j4-5-2/tools/make_evidence.py --gates <gates.json> --out docs/evidence/syzygy-x0j4-5-2/m2b-evidence-2026-12-08.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MUTANTS = "docs/evidence/syzygy-x0j4-5-2/mutants-2026-12-08.json"
TESTS = [
    "apps/syzygy/src/explain/coach-packet.test.ts",
    "apps/syzygy/src/explain/pex-req-050.test.ts",
    "apps/syzygy/src/explain/capture.test.ts",
    "apps/syzygy/src/explain/layout-capture.test.ts",
    "apps/syzygy/src/explain/coach-fixtures.testkit.ts",
    "packages/polaris-explanation/src/coach.test.ts",
]
SUBJECT = [
    "packages/polaris-explanation/recipe/coach.md",
    "packages/polaris-explanation/recipe/profile.json",
    "packages/polaris-explanation/recipe/reader-tasks.md",
    "docs/polaris-explanation/DESIGN-PROFILE.md",
    "packages/polaris-explanation/src/coach.ts",
    "packages/polaris-explanation/src/assessment.ts",
    "packages/polaris-explanation/src/run-record.ts",
    "packages/polaris-explanation/src/stop.ts",
    "packages/polaris-explanation/src/index.ts",
    "apps/syzygy/src/explain/coach-step.ts",
    "apps/syzygy/src/explain/capture.ts",
    "apps/syzygy/src/explain/layout-capture.ts",
    "apps/syzygy/src/explain/session-runner.ts",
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
        "title": "PEX M2-B part 1: the coach's recipe half, its packet and captures, and the escalation",
        "bead": "syzygy-x0j4.5.2",
        "tasks": ["2.6", "2.7"],
        "specification": "openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md (polaris-explanation 0.2.0, A-444); design.md, \"The recipe\" and \"The sessions\"",
        "commit": subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip(),
        "subject": SUBJECT,
        "subjectSha256": {path: digest(path) for path in SUBJECT},
        "testFilesSha256": {path: digest(path) for path in TESTS},
        "mutationRecord": {
            "path": MUTANTS, "commit": mutants["commit"], "killed": mutants["killed"], "survived": mutants["survived"], "of": mutants["of"],
            "unmutatedRunsGreen": mutants["unmutatedRunsGreen"], "unmutatedRunsIdentical": mutants["unmutatedRunsIdentical"],
        },
        "earlierMutationRun": {
            "path": "docs/evidence/syzygy-x0j4-5-2/mutants-2026-12-08-run1.json",
            "commit": json.loads((ROOT / "docs/evidence/syzygy-x0j4-5-2/mutants-2026-12-08-run1.json").read_text())["commit"],
            "note": "34 of 35 killed: K4, which then removed only the `..` segment test, survived, because the second guard (the resolved path held under the site) still refused `../outside.html`. Each guard alone masks the other, so K4 now removes both; the record above is the run after that change.",
        },
        "falsifiersByRequirement": falsifiers,
        "packet": {
            "handover.md": "what the coach is, what it may read, the six dimension names, the repair bound and the one file it returns",
            "recipe/": "coach.md, reader-tasks.md and conventions.md, as the recipe holds them",
            "profile.md": "the design profile the recipe's profile.json names by version, file and sha256, read from docs/polaris-explanation/ and handed only when its digest matches; otherwise absent and the hand-over says why",
            "site/": "every file of the published site, byte for byte",
            "checks.json": "the capability's check results and trust failures for the candidate, as the run record holds them",
            "relationships.json": "the relationship lists of the run's earlier valid assessments, or Unknown with why until one exists",
            "captures.json": "each view a layout capture was asked for, with its viewport and its file or why it has none; or Unknown with why none was made",
            "captures/<n>.json": "the layout captures, at most the settings' count: text, screened as every file of the packet is",
            "source/": "the admitted set, as every session's directory holds it",
        },
        "captureMechanism": [
            "One headless Chrome per coach packet, driven over --remote-debugging-pipe (no debugging port, no dependency), from apps/syzygy/src/explain/capture.ts; the POC's driver is not imported across apps.",
            "Offline: --host-resolver-rules=MAP * ~NOTFOUND, a proxy at a closed port, and each page's network emulated offline. Only file:// pages under the published site are opened, each a regular file and not a link, whose real path lies under the site's real path (#1217 review N2); script is disabled before each page loads.",
            "The packet's captures are bounded at 60 seconds from the browser's start, within a view as well as between views: the view in progress at the bound and every later one is Unknown with why; closing the browser then takes at most 10 seconds more before its process group is killed (#1217 review N1).",
            "Views, at most settings.captures: the route's figure stops (desktop, 1280x800), then its opening at desktop and narrow (390x844) viewports; a journey stop is not captured. Each is one navigation, scrolled by the browser to its fragment, and one DOM snapshot (DOMSnapshot.captureSnapshot, which needs no page script) read into a layout capture.",
            "A layout capture (polaris-explanation/layout-capture/1, apps/syzygy/src/explain/layout-capture.ts) is JSON text: the view, its viewport, the scroll offset, and each visible element and text run in document order with its depth under the body, its box in the viewport, its computed font size and colour, its background when not transparent, an SVG element's fill and stroke, and an element's id. An entry hidden by visibility or opacity 0, of zero size or wholly outside the viewport is left out; past 2,000 entries the capture says how many it left out.",
            "The browser gets PATH only from the command's environment; its profile, HOME, TMPDIR and XDG directories are under <out>/work/cap/, which is removed after the captures. [Inferred] Chrome keeps no file outside them; this is not proven here.",
            "Chrome's own sandbox stays on. Where the host gives it none, every view is Unknown with that reason; only a test, on a site it wrote, turns it off. Where the output directory is too deep for Chrome's singleton socket (107 bytes), every view is Unknown with that reason.",
            "No image is made (ruling B, A-453): design.md's 'viewport captures' are narrowed to the screened text rendering until the owner rules on pixel captures (syzygy-p7je). Each layout capture passes the run's generated-text screen like every file of the packet; one the screen withholds is recorded by digest and the coach is told it was not handed over.",
        ],
        "observed": [
            "[Observed] On this repository's development host on 2026-12-08, Chrome for Testing (ms-playwright chromium-1255) refuses to start with its sandbox: 'No usable sandbox!' (unprivileged user namespaces are refused). So a real run here makes no capture, and says why.",
            "[Observed] With the sandbox off, on a site the test wrote, the capturer returned a desktop layout capture naming the page's red block and its words, and a narrow one scrolled 3,000 pixels to the fragment's blue block and its drawing, with the hidden words left out and no trace of the page's script, which would have added words and removed every block (capture.test.ts).",
            "[Observed] Under the vitest temporary root, the first scratch layout (<out>/work/capture-coach-1/tmp/) put Chrome's singleton socket path past 107 bytes and Chrome exited ('Socket path too long'); the scratch now uses one-letter names and the capturer checks the bound first. The first mutant run of this package (on the PNG version) failed its unmutated e2e capture runs for the same bound under the runner's deeper TMPDIR; the runner now uses a short root and counter-named run directories.",
        ],
        "decisions": [
            "The recipe carries profile.json, naming design profile version 1 by file name and sha256: DESIGN-PROFILE.md stays where the specification names it, and a changed profile changes the recipe's identity, as the specification's 'Design profile' definition says it must.",
            "The coach's attempt is coach-1 and the escalation's escalation-1, each a step of the run's launcher, started only through the send choke point and taken back only through the screened intake; a coach attempt with no usable result is an invalid assessment, an escalation with none an answer recorded as Unknown with why.",
            "A stand-in starts a coach attempt only when it holds coach/ (SessionLauncher.recorded); with no launcher, a coach result handed in with --stand-in is still taken in directly (A-451).",
            "An escalation is owed only for a valid assessment that names a question, while the settings' escalations bound allows one and the run has made none; a run escalates at most once whatever the settings say (PEX-REQ-050).",
            "The answer is kept under candidates/escalation-1/answer.md and recorded in the run record's escalations (candidate, attempt, question, answer file and digest, or Unknown); repairHandOver carries the question and the answer's text beside the repairs.",
            "A published candidate that no coach assessed stops recipe defect with why no coach attempt was started.",
            "An assessment rests only on captures the coach was handed: takeInAssessment takes the views of the captures made and not withheld by the screen, and an assessment whose scope.captures names any other is invalid ('its scope's capture N is not a capture handed to the coach'). A coach result handed in with --stand-in, with no coach attempt, was handed none (#1217 review S1, VIS-2).",
        ],
        "notChecked": [
            "No real coach or escalation session was run: every session here is a stand-in, and nothing reached a provider. Real coach runs are part 2 (task 2.4).",
            "No layout capture has reached a coach session: on this host the sandbox is refused, so a real run here makes none and says why; the stand-in packet tests hand the checker's own layout text. Whether a layout capture is enough for a coach to score visual explanation is task 2.4's calibration to find, not shown here.",
            "The capture bound within a view (#1217 review N1) is not driven by a test: no fixture page holds a view past the bound, so it has no mutant.",
            "The layout capture reads no pixel: an image's colours, a gradient or a drawn path's shape are not in it, and an element clipped by an ancestor's overflow is still listed by its own box.",
            "Whether Chrome writes any file outside the scratch directory it is given is not proven; the capture test checks the scratch is removed and the browser's group is gone.",
            "The coach intake budget (about 8,000 text tokens) is not enforced; a large site is handed whole.",
            "The author session is not handed the design profile (the specification calls it guidance for the author too); author.md is unchanged.",
            "The budget's fit before each step and its exhaustion are the loop's (task 3, M3-B); the coach and escalation attempts are charged as any step, at their ceilings when unreported.",
        ],
        "recoveredFromPolarisV1Final": "nothing",
        "gates": json.loads(Path(args.gates).read_text()),
    }
    Path(args.out).write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
