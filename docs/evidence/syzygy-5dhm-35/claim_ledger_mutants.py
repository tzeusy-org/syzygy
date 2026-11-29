#!/usr/bin/env python3
"""Rule-6 code mutants for packages/polaris-dossier/src/claim-ledger.ts (syzygy-5dhm.35).

Usage: claim_ledger_mutants.py <worktree> <out.json>
Each mutant replaces one fragment (asserted to occur once), runs the unchanged claim-ledger.test.ts, and restores the file. A mutant is
killed when the run fails. The record stores each mutant's old and new fragment and the commit and subject digest it ran at.
"""
import hashlib
import json
import os
import pathlib
import subprocess
import sys

root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
SUBJECT = 'packages/polaris-dossier/src/claim-ledger.ts'
TEST = 'packages/polaris-dossier/src/claim-ledger.test.ts'
MUTANTS = [
    ('citation-id-kept', "Object.entries(citation).filter(([key]) => key !== 'id')", "Object.entries(citation).filter(() => true)"),
    ('label-dropped', "label: value['label'] ?? null,", "label: null,"),
    ('execution-ids-dropped', "{ basis: value['basis'] ?? null, executionIds }", "{ basis: value['basis'] ?? null, executionIds: [] }"),
    ('judgement-dropped', "judgement: value['judgement'] === true,", "judgement: false,"),
    ('unknown-reason-dropped', "unknown: value['reason'] ?? null,", "unknown: null,"),
    ('bare-lead-in-kept', "filter((span) => span.terminated || span.kind !== 'lead-in-without-quote')", "filter(() => true)"),
    ('quoted-text-dropped', "span.terminated ? span.inner : { unterminated: index }", "span.terminated ? '' : { unterminated: index }"),
    ('unclosed-place-dropped', "span.terminated ? span.inner : { unterminated: index }", "span.terminated ? span.inner : null"),
    ('quotation-citation-dropped', "const source = citation === undefined ? { unresolved: name ?? null } : withoutId(citation);", "const source = null;"),
    ('understanding-one-container', "if (understanding !== null) return `understanding/${understanding[1]}`;", "if (understanding !== null) return 'understanding';"),
    ('top-member-introduction', "return top?.[1] ?? 'draft';", "return 'introduction';"),
    ('routes-read-sections', "member === 'taskRoutes' ? TASK_ROUTE_FIELD : member", "member === 'taskRoutes' ? 'sections' : member"),
    ('uncited-not-counted', "if (citations.length === 0 && (marking.label === 'unknown' || marking.judgement === true)) bump(", "if (false) bump("),
    ('uncited-count-unfiltered', "new Map([...counts].filter(([marking]) => other.has(marking)));", "new Map([...counts]);"),
    ('trade-unreported', "if (!named) out.push(", "if (false) out.push("),
    ('diagram-whole-dropped', "list(doc['diagrams']).forEach((diagram) => add('diagrams', 'figure', diagram));", ""),
    ('hero-figure-dropped', "if (isRecord(doc['hero']) && Object.hasOwn(doc['hero'], 'figure')) add('hero', 'figure', doc['hero']['figure']);", ""),
    ('epistemic-unwalked', "if (Object.hasOwn(value, 'epistemic')) add(containerOf(doc, at), 'figure', value);", ""),
    ('disposition-dropped', "if (isRecord(holder) && Object.hasOwn(holder, 'disposition')) add(", "if (false) add("),
    ('unresolved-dropped', "list(doc['unresolved']).forEach((entry) => add(", "list([]).forEach((entry) => add("),
    ('unresolved-question-kept', "omit(entry, ['id', 'question'])", "omit(entry, ['id'])"),
    ('clarification-dropped', "list(doc['clarifications']).forEach((entry) => add(", "list([]).forEach((entry) => add("),
    ('excerpt-language-kept', "omit(value, ['id', 'language'])", "omit(value, ['id'])"),
    ('excerpt-in-draft', "if (value['kind'] === 'code') add(containerOf(doc, at), 'excerpt'", "if (value['kind'] === 'code') add('draft', 'excerpt'"),
    ('figure-citation-id-kept', "if ((key === 'citations' || key === 'evidence') && Array.isArray(member)) {", "if (false) {"),
    ('excerpt-citation-id-kept', "if (key === 'citation' && isRecord(member)) return [key, withoutId(member)];", ""),
    ('analogy-unread', "if (value['kind'] === 'analogy') {", "if (false) {"),
    ('analogy-likeness-unread', "for (const member of ['likeness', 'limit'] as const) {", "for (const member of ['limit'] as const) {"),
    ('analogy-limit-unread', "for (const member of ['likeness', 'limit'] as const) {", "for (const member of ['likeness'] as const) {"),
    ('example-dropped', "if (isRecord(doc['example'])) add('example', 'example', exampleOf(doc['example'], blocks));", ""),
    ('example-step-identity-kept', "atomsOf(only.value) : { unresolved: step ?? null }", "{ id: step } : { unresolved: step ?? null }"),
    ('example-step-marking-dropped', "({ marking: markingOf(value), cited:", "({ marking: null, cited:"),
    ('example-step-citations-dropped', "cited: list(value['citations']).filter(isRecord).map(evidenceOf).sort() });", "cited: [] });"),
    ('example-passes-unsorted', "(typeof sectionId === 'string' ? sectionId : canonical(sectionId))).sort();", "(typeof sectionId === 'string' ? sectionId : canonical(sectionId)));"),
    ('example-passes-dropped', "return { steps, passesBy };", "return { steps };"),
    ('example-reason-kept', "(isRecord(entry) ? entry['sectionId'] ?? null : entry)", "(isRecord(entry) ? canonical(entry) : entry)"),
    ('containers-reversed', "const containers = sorted(new Set([before, after].flatMap((ledger) =>\n    [...ledger.claims.keys(), ...ledger.uncited.keys(), ...ledger.quotations.keys(), ...ledger.counted.keys()])));",
     "const containers = sorted(new Set([before, after].flatMap((ledger) =>\n    [...ledger.claims.keys(), ...ledger.uncited.keys(), ...ledger.quotations.keys(), ...ledger.counted.keys()]))).reverse();"),
]

path = root / SUBJECT
original = path.read_text(encoding='utf-8')
commit = subprocess.run(['git', '-C', str(root), 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
digest = hashlib.sha256(original.encode()).hexdigest()
env = {**os.environ, 'TMPDIR': os.environ.get('TMPDIR', '/home/orca/.tmp/w35')}


def run() -> tuple[int, str]:
    done = subprocess.run(['npx', 'vitest', 'run', TEST], cwd=root, capture_output=True, text=True, env=env)
    tail = [line for line in (done.stdout + done.stderr).splitlines() if line.strip().startswith('Tests ')]
    return done.returncode, tail[-1].strip() if tail else ''


for name, old, _new in MUTANTS:
    assert original.count(old) == 1, (name, original.count(old))
code, summary = run()
assert code == 0, f'the unmutated subject fails: {summary}'
records = []
try:
    for name, old, new in MUTANTS:
        assert original.count(old) == 1, (name, original.count(old))
        path.write_text(original.replace(old, new, 1), encoding='utf-8')
        code, summary = run()
        records.append({'mutant': name, 'old': old, 'new': new, 'outcome': 'killed' if code != 0 else 'SURVIVED', 'tests': summary})
        print(name, records[-1]['outcome'], summary, flush=True)
finally:
    path.write_text(original, encoding='utf-8')
out.write_text(json.dumps({'bead': 'syzygy-5dhm.35', 'subject': SUBJECT, 'subjectSha256': digest, 'commit': commit, 'test': TEST,
                           'baseline': 'passed', 'mutants': records,
                           'killed': sum(r['outcome'] == 'killed' for r in records), 'total': len(records)}, indent=2) + '\n', encoding='utf-8')
