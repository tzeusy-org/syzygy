#!/usr/bin/env python3
"""Mutation run for syzygy-ea4w.8 (glossary terms, schema v25, brief v33, rule glossary-coverage version 1, REQ-polaris-generation-034
version 2.76): each mutant replaces `old` with `new` exactly once in a scratch worktree detached at the commit under test, runs the tests,
and restores the file. Usage: glossary_terms_mutation.py <worktree> <out.json> [--dry]"""
import hashlib, json, os, subprocess, sys, tempfile

WT = sys.argv[1]
OUT = sys.argv[2]
TMP = os.environ.get('TMPDIR', tempfile.gettempdir())
TESTS = ['packages/polaris-dossier/src/glossary-terms.test.ts', 'packages/polaris-dossier/src/glossary-terms-check.test.ts',
         'packages/polaris-dossier/src/draft-schema.test.ts', 'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/agent-texts.test.ts',
         'packages/polaris-dossier/src/render.test.ts', 'apps/three-surface-poc/src/polaris-generation/dossier-glossary-terms.test.ts',
         'apps/three-surface-poc/src/polaris-generation/dossier-reading.test.ts', 'packages/polaris-generation-core/src/quote-locate.test.ts']
GT = 'packages/polaris-dossier/src/glossary-terms.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
CK = 'packages/polaris-dossier/src/check.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
RD = 'packages/polaris-dossier/src/render.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
FIND = 'apps/three-surface-poc/src/polaris-generation/dossier-finding.ts'
LQ = 'packages/polaris-generation-core/src/quote-locate.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, in a scratch worktree detached at ranAt, runs the test '
          'files named in command, and restores the file')
MUTANTS = [
    # Schema v25.
    ('ds-term-optional', DS, "statement: text, scope: text, citations: citations(1) }, [ALIASES_FIELD]),", "statement: text, scope: text, citations: citations(1) }, [ALIASES_FIELD, TERM_FIELD]),"),
    ('ds-term-81', DS, "codePoints: [1, 80] as const", "codePoints: [1, 81] as const"),
    ('ds-aliases-6', DS, "aliases: [1, 5] as const", "aliases: [1, 6] as const"),
    ('ds-aliases-0', DS, "aliases: [1, 5] as const", "aliases: [0, 5] as const"),
    ('ds-no-cf', DS, "const TERM_CHAR = '[^`*\\\\p{Cc}\\\\p{Cf}", "const TERM_CHAR = '[^`*\\\\p{Cc}"),
    ('ds-no-zl', DS, "\\\\p{Cf}\\\\p{Zl}\\\\p{Zp}]';\nconst TERM_EDGE", "\\\\p{Cf}\\\\p{Zp}]';\nconst TERM_EDGE"),
    ('ds-edge-space', DS, "\\\\p{Zp}\\\\p{White_Space}]';", "\\\\p{Zp}]';"),
    ('ds-backtick', DS, "const TERM_CHAR = '[^`*", "const TERM_CHAR = '[^*"),
    ('ds-v25-not-state', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V23 || hasTermForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V23;"),
    ('ds-doc-no-terms', DS, "withTerms(withStateKind(withExample({ root: withHeroRegions(html), defs: withExcerptMarks(defs) }, true)), true)", "withStateKind(withExample({ root: withHeroRegions(html), defs: withExcerptMarks(defs) }, true))"),
    ('ds-doc-undescribed', DS, "defs: withExcerptMarks(defs) }, true)), true)", "defs: withExcerptMarks(defs) }, true)), false)"),
    # Check: schema choice and field-version findings.
    ('cd-v25-on-v23-schema', CD, "const schema = hasTermForm(version) ? terms : ", "const schema = false ? terms : "),
    ('cd-field-version-dropped', CD, "  // `term` or `aliases` on a terminology item in a v23 or earlier draft (version 2.76): likewise, immediately after the state kind's.\n  for (const finding of termFieldVersionFindings(doc)) add(finding);\n", ""),
    ('cd-paths-not-read', CD, "      for (const at of termFieldVersionPaths(doc)) subsectionPaths.add(at);\n", ""),
    ('gt-fv-in-v25', GT, "if (hasTermForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS", "if (!LOCAL_DRAFT_SCHEMA_VERSIONS"),
    ('gt-fv-aliases-only', GT, "TERM_MEMBERS.flatMap((member)", "TERM_MEMBERS.slice(1).flatMap((member)"),
    # glossary-term findings.
    ('ck-findings-dropped', CK, "findings.push(...glossaryTermFindings(walked));", "void glossaryTermFindings;"),
    ('gt-fold-no-case', GT, "value.normalize('NFC').toLowerCase()", "value.normalize('NFC')"),
    ('gt-fold-no-space', GT, ".replace(/\\p{White_Space}+/gu, ' ').replace(/^ | $/gu, '')", ""),
    ('gt-bold-crosses-lines', GT, "/\\*\\*([^*\\n\\r\\u2028\\u2029]+)\\*\\*/gu", "/\\*\\*([^*]+)\\*\\*/gu"),
    ('gt-own-clash-missed', GT, "const owner = own.has(folded) ? id : held.get(folded);", "const owner = held.get(folded);"),
    ('gt-clash-missed', GT, "const owner = own.has(folded) ? id : held.get(folded);", "const owner = own.has(folded) ? id : undefined;"),
    ('gt-scope-not-read', GT, "for (const member of ['statement', 'scope'] as const)", "for (const member of ['statement'] as const)"),
    ('gt-every-span', GT, "      break;\n    }\n  });\n  return findings;", "    }\n  });\n  return findings;"),
    ('gt-alias-not-own', GT, "const declared = declaredTerms(value).find((candidate) => !own.has(fold(candidate)));", "const declared = declaredTerms(value).find((candidate) => fold(candidate) !== fold(term));"),
    # Rule glossary-coverage version 1.
    ('gt-limit-21', GT, "export const UNDEFINED_LIMIT = 20;", "export const UNDEFINED_LIMIT = 21;"),
    ('gt-min-uses-2', GT, "export const UNDEFINED_MIN_USES = 3;", "export const UNDEFINED_MIN_USES = 2;"),
    ('gt-quotes-read', GT, "    for (const piece of ownPieces(textValue)) {", "    for (const piece of [textValue]) {"),
    ('gt-cap-before-screen', GT, "  const undefinedNames = [...uses.values()].filter((entry) => entry.uses >= UNDEFINED_MIN_USES && !isDefined(entry.name));", "  const undefinedNames = [...uses.values()].filter((entry) => entry.uses >= UNDEFINED_MIN_USES && !isDefined(entry.name)).sort((a, b) => b.uses - a.uses || (a.name < b.name ? -1 : 1)).slice(0, UNDEFINED_LIMIT);"),
    ('gt-throw-admitted', GT, "try { answer = admit(entry.name); } catch { answer = 'unavailable'; }", "try { answer = admit(entry.name); } catch { answer = 'admitted'; }"),
    ('gt-unavailable-shown', GT, "if (answer === 'admitted') shown.push", "if (answer !== 'withheld') shown.push"),
    ('gt-no-plural', GT, "return folded.endsWith('s') && defined.has(folded.slice(0, -1));", "return false;"),
    ('gt-sentence-start-kept', GT, "let kept = before === '' || SENTENCE_END.test(before) ? runWords.slice(1) : runWords;", "let kept = runWords;"),
    ('gt-stop-words-kept', GT, "    while (kept.length > 0 && STOP_WORDS.has(kept[0]!)) kept = kept.slice(1);\n", ""),
    ('gt-five-words', GT, "kept.length >= 2 && kept.length <= 4", "kept.length >= 2 && kept.length <= 5"),
    ('gt-code-stop-kept', GT, "if (CODE_NAME.test(content) && !STOP_CODE_NAMES.has(content))", "if (CODE_NAME.test(content))"),
    ('gt-code-any', GT, "const CODE_NAME = /^[A-Za-z_][A-Za-z0-9_-]{1,39}$/u;", "const CODE_NAME = /^.{2,40}$/u;"),
    ('gt-phrase-first', GT, "(a.kind === b.kind ? 0 : a.kind === 'code' ? -1 : 1)", "(a.kind === b.kind ? 0 : a.kind === 'code' ? 1 : -1)"),
    ('gt-pages-no-dives', GT, "const contentPages = 1 + poles + dives;", "const contentPages = 1 + poles;"),
    ('gt-floor-inclusive', GT, "belowFloor: items.length < 2 * contentPages,", "belowFloor: items.length <= 2 * contentPages,"),
    ('gt-unknown-absent', GT, "    return { rule: GLOSSARY_COVERAGE, state: 'unknown', reason: 'computation-failed' };", "    return undefined as never;"),
    ('gt-empty-as-termless', GT, "items.length === 0 ? { rule: GLOSSARY_COVERAGE, state: 'empty' } :", ""),
    ('ck-advice-dropped', CK, "    ...(glossary === undefined ? {} : { glossaryAdvice: glossary }),\n", ""),
    ('ck-advice-unscreened', CK, "glossaryAdvice(doc, admitOf(screen))", "glossaryAdvice(doc, () => 'admitted')"),
    # Render.
    ('rd-title-from-id', RD, "return { ...entry, title: record[TERM_FIELD], term: record[TERM_FIELD],", "return { ...entry, term: record[TERM_FIELD],"),
    ('rd-no-term', RD, "if (!termed || typeof record[TERM_FIELD] !== 'string') return entry;", "if (true) return entry;"),
    ('rd-understanding-by-id', RD, "items: list(understanding[key]).map((value) => titledByTerm(key, value, understandingItem('understanding', value)))", "items: list(understanding[key]).map((value) => understandingItem('understanding', value))"),
    ('site-dfn-display', SITE, ": `<dfn>${escape(term.term)}</dfn>${", ": `<dfn>${escape(glossaryDisplayName(term.term))}</dfn>${"),
    ('site-aliases-unescaped', SITE, "(also ${term.aliases.map(escape).join(', ')})", "(also ${term.aliases.join(', ')})"),
    ('site-aliases-dropped', SITE, "term.aliases === undefined || term.aliases.length === 0 ? ''", "true ? ''"),
    ('site-link-by-id', SITE, "const names = term.term !== undefined ? [...new Set([term.term, ...(term.aliases ?? [])])] : glossaryNameForms(term.title ?? term.id);", "const names = glossaryNameForms(term.title ?? term.id);"),
    ('site-link-no-aliases', SITE, "[...new Set([term.term, ...(term.aliases ?? [])])]", "[term.term]"),
    ('site-link-v25-hyphen', SITE, "[...new Set([term.term, ...(term.aliases ?? [])])]", "glossaryNameForms(term.term)"),
    ('site-shortest-first', SITE, ".sort((a, b) => b.length - a.length)", ".sort((a, b) => a.length - b.length)"),
    ('site-later-wins', SITE, "if (form !== '' && !glossaryByForm.has(form)) glossaryByForm.set(form, term);", "if (form !== '') glossaryByForm.set(form, term);"),
    ('site-index-display', SITE, "{ id: term.id, name: term.term, verbatim: true, ...", "{ id: term.id, name: term.term, ..."),
    ('find-verbatim-ignored', FIND, "{ id: term.id, name: term.name, forms: [...new Set(", "{ id: term.id, name: glossaryDisplayName(term.name), forms: [...new Set("),
    # Repairs after code review REA8-CODE (round 3).
    ('rd-term-unscreened', RD, "try { return screen.screenBody(member) === 'secret-detector-match'; } catch { return true; }", "return false;"),
    ('rd-screen-throw-admits', RD, "try { return screen.screenBody(member) === 'secret-detector-match'; } catch { return true; }", "try { return screen.screenBody(member) === 'secret-detector-match'; } catch { return false; }"),
    ('rd-aliases-unscreened', RD, "[value[TERM_FIELD], ...list(value[ALIASES_FIELD])].some(", "[value[TERM_FIELD]].some("),
    ('rd-held-kept-in-glossary', RD, "(withheldNote(value) === undefined && !termHeld(value))", "(withheldNote(value) === undefined)"),
    ('rd-held-titled-by-term', RD, "title: termHeld(value) ? WITHHELD_TEXT : value[TERM_FIELD]", "title: value[TERM_FIELD]"),
    ('lq-unterminated-to-quote', LQ, "end: close === -1 ? limit : close + 1", "end: close === -1 ? open + 1 : close + 1"),
    ('lq-closing-quote-kept', LQ, "end: close === -1 ? limit : close + 1", "end: close === -1 ? limit : close"),
    ('find-v25-hyphen-forms', FIND, "pattern = wordPattern(term.forms.length > 0 ? term.forms :", "pattern = wordPattern(false ? term.forms :"),
    ('find-v25-no-aliases', FIND, "forms: [...new Set([term.name, ...(term.aliases ?? [])])] }", "forms: [term.name] }"),
    ('site-index-no-aliases', SITE, ", ...(term.aliases === undefined ? {} : { aliases: term.aliases }) }", " }"),
    # Brief v33.
    ('br-version', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v33';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v31';"),
    ('br-paragraph-no-bold', BR, " Do not write bold in a statement or scope:", " Write bold in a statement or scope:"),
]

# 'gt-unterminated-kept' (rounds 1 and 2) is retired: since REA8-CODE note 5, glossary-terms.ts takes check's scanner's ranges, mutated as lq-*.
EQUIVALENT = {
    'rd-title-from-id': ('Equivalent: every place the site reads a glossary entry\'s `title` (the dt, the link names, the Index) reads its `term` '
                         'first where the entry carries one, and the dd is drawn with `title: null`, so a v25 entry\'s `title` is read nowhere; '
                         'render.ts sets it to the term so a future reader of `title` gets the term.'),
}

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
        'format': 'mutation-run/1', 'bead': 'syzygy-ea4w.8', 'date': os.environ.get('MUT_DATE', '2026-11-30'), 'ranAt': commit, 'subject': subject,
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
