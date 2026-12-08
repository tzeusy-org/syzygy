#!/usr/bin/env python3
"""Builds m1f-evidence-2026-12-08.json: the bead's AC and tasks.md milestone 1 acceptance, decided item by item.
Figures are read from the retained records, never typed."""
import hashlib
import json
import re
from pathlib import Path

W = Path('/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.4.6')
E = W / 'docs/evidence/syzygy-x0j4/m1f'
real = json.loads((E / 'real-record-2026-12-08.json').read_text())
counts = json.loads((E / 'real-2026-12-08/site-counts.json').read_text())['sites']
base = json.loads((W / 'docs/evidence/syzygy-x0j4/baseline/baseline-record.json').read_text())
raw_path = E / 'assessment-2026-12-08/M1F-ASSESSMENT-RAW.md'
raw = raw_path.read_text()
judged = {k: int(v) for k, v in re.findall(r'^\| (supports|does not support|cannot tell) \| (\d+) \|', raw, re.M)}
obs = real['observed']
tests = sorted(p.name for p in (W / 'apps/syzygy/src/explain').glob('pex-req-*.test.ts'))


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


M1 = ['001', '002', '003', '004', '005', '010', '011', '012', '013', '020', '021', '022', '033', '034', '052']
records = {
    '001': ['syzygy-x0j4-4-1'], '005': ['syzygy-x0j4-4-1', 'syzygy-x0j4-4-2'], '052': ['syzygy-x0j4-4-1', 'syzygy-x0j4-4-5'],
    '002': ['syzygy-x0j4-4-2', 'syzygy-x0j4-4-5'], '003': ['syzygy-x0j4-4-2', 'syzygy-x0j4-4-5'],
    '004': ['syzygy-x0j4-4-2', 'syzygy-x0j4-4-5', 'syzygy-x0j4-4-7'],
    '010': ['syzygy-x0j4-4-2', 'syzygy-x0j4-4-3', 'syzygy-x0j4-4-4', 'syzygy-x0j4-4-5'],
    '011': ['syzygy-x0j4-4-3'], '012': ['syzygy-x0j4-4-3', 'syzygy-x0j4-4-4'], '013': ['syzygy-x0j4-4-3', 'syzygy-x0j4-4-4'],
    '020': ['syzygy-x0j4-4-4'], '021': ['syzygy-x0j4-4-4'], '022': ['syzygy-x0j4-4-4'], '033': ['syzygy-x0j4-4-4'], '034': ['syzygy-x0j4-4-4'],
}

evidence = {
    'title': 'polaris-explanation M1-F: the first real author run on psf/requests, which ends milestone 1',
    'bead': 'syzygy-x0j4.4.6',
    'date': '2026-12-08',
    'commit': real['command']['syzygyCommit'],
    'commitNote': 'the commit the command was built and run at; the evidence lands in the commit after it',
    'subject': real['subject'],
    'subjectDigests': real['digests'],
    'citations': {
        'syzygy-08i9': 'owner question: SEC-5 withholds sessions.py, adapters.py and auth.py of the subject whole, so its transport and redirect mechanisms cannot be explained from admitted files; the detectors are unchanged',
        'syzygy-x0j4.11': 'the stop label "recipe defect" for a run whose command has no coach yet (tasks 2.1 to 2.7) is questioned there',
    },
    'outcome': {
        'oneOutcome': obs['stop'],
        'reading': 'the attempt completed and a candidate was published; the run stopped with the command\'s one stop, "recipe defect", because this version has no assessment step (syzygy-x0j4.11). A stopped run is a valid outcome of this bead (AC 3)',
        'usage': obs['usageAsTheToolReported'],
        'commandSeconds': real['command']['commandSeconds'],
    },
    'beadAcceptance': {
        '1': {
            'decision': 'holds',
            'what': 'one real author attempt through M1-A to M1-E ended with a published site and a run record with exactly one outcome',
            'evidence': ['real-record-2026-12-08.json (observed.exit, observed.state, observed.stop, observed.outcomes)', 'real-2026-12-08/output/run-record.json', 'real-2026-12-08/output/site/'],
            'caveat': 'one of the five authored pages (journey.html) was withheld by screening and published as a refusal notice (real-record journeyPageWithheld)',
        },
        '2': {
            'decision': 'holds',
            'what': 'the record, the site and the checker output are retained under docs/evidence/syzygy-x0j4/m1f/ with the subject (psf/requests at the commit, tree named) and the digests (run record, site manifest, candidate, recipe, policy)',
            'evidence': ['real-2026-12-08/output/ (run-record.json carries every check result: the checker output)', 'real-record-2026-12-08.json subject and digests'],
        },
        '3': {
            'decision': 'holds',
            'what': 'the report states what was observed, usage as the tool reported it, and compares with the baseline only what was measured on both',
            'evidence': ['real-record-2026-12-08.json observed.usageAsTheToolReported', 'comparison below'],
        },
        '4': {
            'decision': 'holds',
            'what': 'tasks.md milestone 1 acceptance decided item by item (milestoneAcceptance below); task 1.18 ticked',
        },
    },
    'milestoneAcceptance': {
        'AC-1 to AC-11 for PEX-REQ-001 to 005, 010 to 013, 020 to 022, 033, 034 and 052': {
            'decision': 'holds as recorded by the packages that built them; M1-F re-derived only the file census and the mutant tallies',
            'conformanceFiles': {f'PEX-REQ-{n}': f'apps/syzygy/src/explain/pex-req-{n}.test.ts' for n in M1},
            'everyFilePresent': all(f'pex-req-{n}.test.ts' in tests for n in M1),
            'evidenceRecords': {f'PEX-REQ-{n}': [f'docs/evidence/{d}/' for d in records[n]] for n in M1},
            'mutants': 'each named record\'s mutants file (old and new fragments, commit, subject digest, outcome); every mutant tagged with a milestone 1 requirement in the latest record of each package was killed (one PEX-REQ-013 survivor in docs/evidence/syzygy-x0j4-4-3/mutants-2026-12-08-run1.json was killed in the later runs of that package)',
            'notRederived': 'whether each falsifier the specification lists has its own mutant (AC-4) is each package\'s claim (falsifiersByRequirement in the M1-E and x0j4.4.7 records, acceptance in the others); M1-F did not re-read the falsifier lists',
            'gates': 'AC-10: npm run check:all and the read census on all three tiers ran at this branch\'s head before the pull request (gates below)',
        },
        'allow-list fixtures: one refused per refusal class, one admitted per construct': {
            'decision': 'holds',
            'testedIn': 'apps/syzygy/src/explain/pex-req-010.test.ts (REFUSED and COVERAGE_HTML, COVERAGE_SVG, COVERAGE_CSS)',
            'evidence': 'docs/evidence/syzygy-x0j4-4-3/m1c-evidence-2026-12-08.json milestoneAcceptance',
        },
        'keyboard and offline checks in a headless browser, focus emulation on, network disabled, browser build recorded': {
            'decision': 'holds for the conformance tests; not for the real site',
            'testedIn': 'apps/syzygy/src/explain/pex-req-013.test.ts and pex-req-034.test.ts, e2e tier, through launchBrowser with Network.emulateNetworkConditions offline',
            'evidence': 'browser in docs/evidence/syzygy-x0j4-4-3/m1c-evidence-2026-12-08.json and docs/evidence/syzygy-x0j4-4-4/m1d-evidence-2026-12-08.json (Google Chrome for Testing 159.0.8154.6)',
            'limit': 'the real run\'s site was checked by the command\'s own static offline and keyboard checks; no headless browser opened it',
        },
        'secret fixtures synthetic only': {
            'decision': 'holds as recorded',
            'evidence': 'docs/evidence/syzygy-x0j4-4-1/m1a-evidence-2026-12-08.json and docs/evidence/syzygy-x0j4-4-2/m1b-evidence-2026-12-08.json (acceptance AC-8)',
            'm1f': 'M1-F adds no fixture; the retained real output passed the run\'s own screening, and the one withheld item appears by digest only',
        },
        'one fixture candidate published for one mechanism of the reference subject, every check recorded, no provider reached': {
            'decision': 'holds',
            'evidence': ['stand-in-record-2026-12-08.json (phase 1: published, every check in the run record)', 'real-record-2026-12-08.json standInNetwork (the same run repeated at this commit under strace: 0 connects, only node and git started)'],
            'contradiction': 'the stand-in run record\'s sends[0] says outcome "sent" to anthropic, though nothing was sent: no session starts for a stand-in, and the strace saw 0 connects. The record overstates; syzygy-x0j4.15 corrects what the command writes',
        },
        'one real author attempt (1.18): working directory holds no file outside the admitted set and the recipe': {
            'decision': 'not met as worded; substitute evidence',
            'why': 'the item asks for a listing by the checker; the command does not list the working directory into its record, so the only listing is tools/run_real.py\'s, and it cannot establish absence',
            'limits': obs['workingDirectory']['limits'],
            'substituteEvidence': {k: obs['workingDirectory'][k] for k in ('listings', 'sourceFilesSeen', 'admitted', 'sourceEqualsAdmitted', 'recipeFiles', 'promptFile', 'promptFileIs', 'outputDirectory', 'outputDirectoryIs', 'outFiles', 'otherEntries')},
            'followUp': 'syzygy-x0j4.14: the command records and checks the listing itself',
            'task118': 'task 1.18 stays ticked: its own text (one real author attempt on the reference subject for one mechanism) is met',
        },
        'one real author attempt (1.18): process reached no destination but the declared provider (CC-SEC-2)': {
            'decision': 'holds',
            'observed': obs['network'],
            'programs': obs['programs'],
            'programsWithArguments': obs['programsWithArguments'],
            'unscreenedCloneOpened': obs['unscreenedCloneOpened'],
        },
    },
    'tasksTicked': {'1.18': 'the real attempt on the reference subject ran (this record)'},
    'assessment': {
        'how': 'one fresh agent session with no prior context, given the published site, the admitted files\' bytes from git at the pin, the admitted list and recipe/reader-tasks.md (the packet, listed by digest), and not the baseline, the transcript or the implementing session\'s opinion',
        'brief': 'assessment-2026-12-08/brief.md',
        'raw': 'assessment-2026-12-08/M1F-ASSESSMENT-RAW.md',
        'rawSha256': sha(raw_path),
        'head': raw.splitlines()[:4],
        'statementSupport': judged,
        'readerTasks': 'answered from the site for tasks 1, 3, 4 and 5; task 2 ("follow the site\'s journey") could not be done as asked, because the journey page was withheld (raw, Part 1)',
        'campaign': 'not registered: the review-campaign partition (scripts/check_docs_review_campaign_partition.py) covers docs/reviews/ only, and the lead placed the raw under docs/evidence/syzygy-x0j4/; the plan\'s registration step has no population to join. Because the raw quotes the subject\'s paths, it joins the raw-review class of scripts/check_governance.py by its own pattern (PEX_ASSESSMENT_RAW, beside the reconciliation\'s history raws), so every consumer of _is_raw_review treats it as raw review, CG-1b among them; a selftest case fails when the pattern is removed',
        'oneRound': 'one assessment, no confirmation round (D10); its findings are reported, not repaired: the site is the run\'s output',
    },
    'comparison': {
        'measuredOnBoth': {name: counts[name] for name in ('run-a', 'run-b', 'real')},
        'how': 'tools/count_sites.py over the baseline sites and this site\'s authored pages (site/pages, the refusal notice among them), resolving each citation against the whole tree at the pin',
        'reading': [
            'the real site has fewer pages and figures than either baseline site, and one of its pages is a refusal notice',
            'every real citation resolves and none falls in a withheld file; most baseline citations fall in files this run\'s policy withholds, which a run of the explain command could not cite',
        ],
        'baselineReportedCounts': 'baseline-record.json reports the baseline\'s own counts; the script\'s recount is the figure compared',
        'footnote': [
            'citations: on the baseline sites, <cite> elements naming file:line; on the real site, data-pex-ref attributes. Citations written inside SVG <text> elements are not counted: 22 matches of [A-Za-z0-9_./-]+[.]py:[0-9]+ inside <text> on run-a (24 <text> elements naming any file:line), none on run-b, re-derived 2026-12-08 by a Python re sweep of the retained baseline HTML',
            'resolve at the pin: the path is tracked at the commit and the cited lines exist there; this is not the command\'s reference check, which also matches a claimed quotation and resolves only against the admitted set',
            'pages: every HTML file of a baseline site, but only site/pages of the real site (the shell\'s own pages not counted)',
        ],
        'notComparable': [
            'the mechanism: the baseline explained redirects, this run request preparation (the target decision above)',
            'cost: the baseline record holds no usage (Unknown); this run\'s usage is the tool\'s report',
            'reader understanding: no reader measured either baseline site; the fresh assessment read only this site',
            'statement support on the baseline: not assessed',
        ],
    },
    'findingsForTheLead': [
        'the refusal notice for journey.html says "nothing of it was removed or rewritten" and names the class unparseable, while the page publication saw was the screening marker that replaced the authored page whole; the run record carries the redaction, the published notice does not',
        'which detector matched journey.html is not known (record by digest only, working directory removed)',
        'the fresh assessment judged 4 route statements "does not support" and 7 "cannot tell" (raw, Part 2)',
    ],
    'notChecked': real['notChecked'] + [
        'AC-4 per falsifier (see milestoneAcceptance)',
    ],
}
(E / 'm1f-evidence-2026-12-08.json').write_text(json.dumps(evidence, indent=1, ensure_ascii=False) + '\n')
print(json.dumps(evidence['comparison']['measuredOnBoth'], indent=1))
print(judged, evidence['milestoneAcceptance']['AC-1 to AC-11 for PEX-REQ-001 to 005, 010 to 013, 020 to 022, 033, 034 and 052']['everyFilePresent'])
print(list(base.keys())[:10])
