#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.52 (term order, schema v27, brief v35, rule term-order version 1, REQ-polaris-generation-034 version
2.78): each mutant replaces `old` with `new` exactly once in a scratch worktree detached at the commit under test, runs the tests, and
restores the file. Usage: term_order_mutation.py <worktree> <out.json> [--dry]"""
import hashlib, json, os, subprocess, sys, tempfile

WT = sys.argv[1]
OUT = sys.argv[2]
TMP = os.environ.get('TMPDIR', tempfile.gettempdir())
TESTS = ['packages/polaris-dossier/src/term-order.test.ts', 'packages/polaris-dossier/src/term-order-check.test.ts',
         'packages/polaris-dossier/src/draft-schema.test.ts', 'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/agent-texts.test.ts',
         'packages/polaris-dossier/src/reading-ledger.test.ts', 'packages/polaris-dossier/src/page-views.test.ts']
TO = 'packages/polaris-dossier/src/term-order.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
CK = 'packages/polaris-dossier/src/check.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
PV = 'packages/polaris-dossier/src/page-views.ts'
RL = 'packages/polaris-dossier/src/reading-ledger.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, in a scratch worktree detached at ranAt, runs the test '
          'files named in command, and restores the file')
MUTANTS = [
    # Schema v27.
    ('ds-v27-not-term', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V25 || hasIntroductionForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V25;"),
    ('ds-member-required', DS, "properties: { ...arm.properties, [INTRODUCED_IN_FIELD]: introducedIn } })", "properties: { ...arm.properties, [INTRODUCED_IN_FIELD]: introducedIn }, required: [...arm.required, INTRODUCED_IN_FIELD] })"),
    ('ds-inferred-arm-only', DS, "oneOf: item.oneOf.map((arm) => ({", "oneOf: item.oneOf.map((arm, k) => k === 1 ? arm : ({"),
    ('ds-doc-no-member', DS, "withIntroductions(withTerms(withPageViews(", "(withTerms(withPageViews("),
    ('ds-doc-undescribed', DS, "defs: withExcerptMarks(defs) }, true)), true), true), true));", "defs: withExcerptMarks(defs) }, true)), true), true), false));"),
    ('ds-issued-v25', DS, "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V27;", "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V25;"),
    # Check: schema choice and field-version findings.
    ('cd-v27-on-v25-schema', CD, "const schema = hasIntroductionForm(version) ? introductions : ", "const schema = false ? introductions : "),
    ('cd-fv-dropped', CD, "  // `introducedIn` on a terminology item in a v25 or earlier draft (version 2.78): likewise, immediately after those.\n  for (const finding of introductionFieldVersionFindings(doc)) add(finding);\n", ""),
    ('cd-paths-not-read', CD, "      for (const at of introductionFieldVersionPaths(doc)) subsectionPaths.add(at);\n", ""),
    ('to-fv-in-v27', TO, "if (hasIntroductionForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS", "if (!LOCAL_DRAFT_SCHEMA_VERSIONS"),
    ('to-fv-unknown-version', TO, "if (hasIntroductionForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];", "if (hasIntroductionForm(version)) return [];"),
    # Scaffolding: every reader but the rule gets the draft without the member.
    ('pv-strip-dropped', PV, "  if (hasIntroductionForm(doc['schemaVersion']) && isRecord(doc['understanding'])", "  if (false && isRecord(doc['understanding'])"),
    ('ck-reads-stripped', CK, "termOrderAdvice(paged, ", "termOrderAdvice(doc, "),
    # Check's report.
    ('ck-advice-dropped', CK, "    ...(termOrder === undefined ? {} : { termOrderAdvice: termOrder }),\n", ""),
    ('ck-advice-unscreened', CK, "(value) => screen.screenBody(value) === 'secret-detector-match',", "() => false,"),
    # Rule term-order version 1.
    ('to-undeclared-derived', TO, "if (!isRecord(doc) || !hasIntroductionForm(doc['schemaVersion'])) return { rule: TERM_ORDER, state: 'undeclared' };", "if (!isRecord(doc)) return { rule: TERM_ORDER, state: 'undeclared' };"),
    ('to-unknown-absent', TO, "    return { rule: TERM_ORDER, state: 'unknown', reason: 'computation-failed' };", "    return undefined as never;"),
    ('to-limit-51', TO, "export const TERM_ORDER_LIMIT = 50;", "export const TERM_ORDER_LIMIT = 51;"),
    ('to-throw-admitted', TO, "try { return held(value); } catch { return true; }", "try { return held(value); } catch { return false; }"),
    ('to-withheld-linked', TO, "!uncited[index] && !withheldItem[index] && typeof", "!uncited[index] && typeof"),
    ('to-unknown-linked', TO, "if (item['label'] !== 'inferred' || uncited[index]) { notLinked", "if (uncited[index]) { notLinked"),
    ('to-unknown-items-link', TO, "isRecord(item) && item['label'] === 'inferred' && !uncited[index]", "isRecord(item) && !uncited[index]"),
    ('to-aliases-ignored', TO, "[item[TERM_FIELD], ...list(item[ALIASES_FIELD])]", "[item[TERM_FIELD]]"),
    ('to-no-plural', TO, "[base, `${base}s`, capitalised,", "[base, capitalised,"),
    ('to-no-upper', TO, "`${capitalised}s`, base.toUpperCase()]", "`${capitalised}s`]"),
    ('to-last-owns', TO, "if (form !== '' && !byForm.has(form)) byForm.set(form, index);", "if (form !== '') byForm.set(form, index);"),
    ('to-shortest-first', TO, "sort((a, b) => b.length - a.length)", "sort((a, b) => a.length - b.length)"),
    ('to-no-escape', TO, "for (const match of escape(part).matchAll(forms.pattern))", "for (const match of part.matchAll(forms.pattern))"),
    ('to-lookbehind-loose', TO, "(?<![\\\\p{L}\\\\p{N}_&;/.-])", "(?<![\\\\p{L}\\\\p{N}_])"),
    ('to-lookahead-loose', TO, "(?![\\\\p{L}\\\\p{N}_/-]|\\\\.[\\\\p{L}\\\\p{N}])", "(?![\\\\p{L}\\\\p{N}_])"),
    ('to-case-folded', TO, "'gu');\n  return { byForm, pattern };", "'giu');\n  return { byForm, pattern };"),
    ('to-code-read', TO, "for (const part of piece.split(CODE_SPAN))", "for (const part of [piece])"),
    ('to-quotes-read', TO, "for (const piece of ownPieces(value))", "for (const piece of [value])"),
    ('to-table-read', TO, "const silent = (value: Doc): boolean => value['kind'] === 'table';", "const silent = (value: Doc): boolean => false;"),
    ('to-nonnormative-read', TO, "const ownTextSilent = (value: Doc): boolean => value['label'] === 'non-normative';", "const ownTextSilent = (value: Doc): boolean => false;"),
    ('to-nonnormative-children-silent', TO, "    if (!isRecord(current) || silent(current)) continue;\n", "    if (!isRecord(current) || silent(current) || ownTextSilent(current)) continue;\n"),
    ('to-uncited-linked', TO, "item['label'] === 'inferred' && !uncited[index] && !withheldItem[index]", "item['label'] === 'inferred' && !withheldItem[index]"),
    ('to-uncited-not-counted', TO, "if (item['label'] !== 'inferred' || uncited[index]) { notLinked", "if (item['label'] !== 'inferred') { notLinked"),
    ('to-uncited-throw-linked', TO, "try { return isWithheldItem(item); } catch { return true; }", "try { return isWithheldItem(item); } catch { return false; }"),
    ('ck-uncited-ignored', CK, "(item) => isWithheldElement(item, { citedBlobs, admitted, screen, consented: checked.contentClasses })", "() => false"),
    ('to-nested-unresolved', TO, "    for (const nested of nestedBlocks(entry.block)) if (!byId.has(nested.id))", "    for (const nested of [] as ReturnType<typeof nestedBlocks>) if (!byId.has(nested.id))"),
    ('to-nested-own-words', TO, "if (introduction.silenced || !usesOf(introduction.record).has(index)) unused.push(id);", "if (introduction.silenced || !topUses[introduction.top]!.has(index)) unused.push(id);"),
    ('to-silenced-read', TO, "if (introduction.silenced || !usesOf", "if (!usesOf"),
    ('to-no-shallower', TO, "entry.depth < at.depth ? 'shallower' : null", "null"),
    ('to-shallower-equal', TO, "entry.depth < at.depth ? 'shallower'", "entry.depth <= at.depth ? 'shallower'"),
    ('to-order-by-item', TO, "early.sort((a, b) => a.position - b.position || a.index - b.index);", "early.sort((a, b) => a.index - b.index || a.position - b.position);"),
    ('to-unplaced-read', TO, "    if (at === null) return;\n    units.push({ page: at, blocks: sectionBlockDepths(doc, section) });", "    units.push({ page: at ?? 'index.html', blocks: sectionBlockDepths(doc, section) });"),
    ('to-pages-draft-order', TO, "const ordered = pages.flatMap((name) => units.filter((unit) => unit.page === name));", "const ordered = units;"),
    ('to-dive-depth-2', TO, "blocks: list(dive['paragraphs']).map((block) => ({ block, depth: 1 as const }))", "blocks: list(dive['paragraphs']).map((block) => ({ block, depth: 2 as const }))"),
    ('to-introduction-unread', TO, "  if (isRecord(doc['introduction'])) units.push", "  if (false) units.push"),
    ('to-first-id-last', TO, "if (entry.id !== undefined && !byId.has(entry.id)) byId.set", "if (entry.id !== undefined) byId.set"),
    # The code review's mutants (R52-CODE, M1 and M4).
    ('r52-m1-each-entry-alone', TO, "new Set(wordsOf(block).flatMap((value) => usesIn(value, forms)))", "new Set(linked.flatMap((e) => wordsOf(block).flatMap((value) => usesIn(value, termForms([e])))))"),
    ('r52-m4-unused-unbounded', TO, "unused: unused.slice(0, TERM_ORDER_LIMIT), unusedNotListed: Math.max(0, unused.length - TERM_ORDER_LIMIT),", "unused: unused, unusedNotListed: 0,"),
    # The ledger's depths, shared with the rule.
    ('rl-unknown-not-lifted', RL, "const lifted = k === 0 || holdsUnknown(entry) ||", "const lifted = k === 0 ||"),
    ('rl-worth-not-lifted', RL, " || (isRecord(entry) && entry[WORTH_KNOWING_FIELD] === true);\n    out.push", ";\n    out.push"),
    ('rl-answer-depth-2', RL, "out.push({ block: subsection['answer'], depth: 1 });", "out.push({ block: subsection['answer'], depth: 2 });"),
    ('rl-subsection-depth-2', RL, "depth: holdsUnknown(entry) ? 1 : 3 });", "depth: holdsUnknown(entry) ? 1 : 2 });"),
    # Brief v35.
    ('br-v33', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v35';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v33';"),
    ('br-paragraph-dropped', BR, "    '',\n    INTRODUCED_IN_PARAGRAPH,\n", ""),
    ('br-paragraph-changed', BR, "'others. `introducedIn` is never published;", "'others. `introducedIn` is not published;"),
]

EQUIVALENT = {}

def run_tests():
    with tempfile.NamedTemporaryFile('r', suffix='.json', dir=TMP, delete=False) as f:
        report = f.name
    proc = subprocess.run(['npx', 'vitest', 'run', *TESTS, '--reporter=json', f'--outputFile={report}'], cwd=WT, capture_output=True, text=True, timeout=900)
    failed = []
    try:
        data = json.load(open(report))
        for suite in data.get('testResults', []):
            for t in suite.get('assertionResults', []):
                if t.get('status') == 'failed':
                    msg = (t.get('failureMessages') or [''])[0].split('\n')[0][:300]
                    failed.append({'test': t.get('title'), 'message': msg})
            if suite.get('status') == 'failed' and not suite.get('assertionResults'):
                failed.append({'test': f"(suite) {suite.get('name', '').replace(WT + '/', '')}", 'message': (suite.get('message') or '').split('\n')[0][:300]})
    except Exception as e:  # noqa: BLE001
        failed.append({'test': '(no report)', 'message': str(e)[:300]})
    os.unlink(report)
    return proc.returncode, failed

def main():
    commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=WT, capture_output=True, text=True).stdout.strip()
    dirty = subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=WT, capture_output=True, text=True).stdout.strip()
    if dirty:
        sys.exit('worktree has tracked changes; commit first')
    files = sorted({m[1] for m in MUTANTS} | set(TESTS))
    subject = {p: hashlib.sha256(open(os.path.join(WT, p), 'rb').read()).hexdigest() for p in files}
    ids = [m[0] for m in MUTANTS]
    if len(set(ids)) != len(ids):
        sys.exit('duplicate mutant id')
    for mid, path, old, new in MUTANTS:
        text = open(os.path.join(WT, path), encoding='utf-8').read()
        if text.count(old) != 1:
            sys.exit(f'{mid}: old fragment occurs {text.count(old)} times in {path}')
    if len(sys.argv) > 3 and sys.argv[3] == '--dry':
        print('fragments ok', len(MUTANTS)); return
    base_code, base_failed = run_tests()
    if base_code != 0:
        sys.exit(f'baseline fails: {base_failed[:3]}')
    out = []
    only = set(filter(None, os.environ.get('MUT_ONLY', '').split(',')))
    for mid, path, old, new in MUTANTS:
        if only and mid not in only:
            continue
        full = os.path.join(WT, path)
        original = open(full, encoding='utf-8').read()
        try:
            open(full, 'w', encoding='utf-8').write(original.replace(old, new, 1))
            code, failed = run_tests()
        finally:
            open(full, 'w', encoding='utf-8').write(original)
        killed = code != 0
        out.append({'id': mid, 'file': path, 'old': old, 'new': new, 'killed': killed, 'failedTests': failed, **({'equivalent': EQUIVALENT[mid]} if mid in EQUIVALENT else {})})
        print(mid, 'killed' if killed else 'SURVIVED', len(failed), flush=True)
    assert subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=WT, capture_output=True, text=True).stdout.strip() == ''
    record = {
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.52', 'date': os.environ.get('MUT_DATE', '2026-12-01'), 'ranAt': commit, 'subject': subject,
        'command': 'npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'only': sorted(only), 'method': METHOD,
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
