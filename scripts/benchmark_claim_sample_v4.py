#!/usr/bin/env python3
"""Benchmark protocol version 4: the blind scrub, the whole-text claim draw with table headers and derivation custody, the blind
checker input and the claim tally with the derived-shown rule (syzygy-5dhm.144).

The protocol is docs/polaris-generation/BENCHMARK-v4.md; this file is frozen with it. Version 3's sampler
(scripts/benchmark_claim_sample_v3.py) stays as it was frozen.

Population. An artifact is a Markdown file or a directory of `.md` files, read in sorted path order; in a directory, a page whose class
is `navigation` (scripts/dossier_site_to_text.page_class over scripts/dossier_page_classes.json) is left out. Pages are joined with a
form-feed line, which ends every table, scope and open code fence. Its claim population is built in this order, every rule applied to every arm alike:
  1. lines inside code fences are dropped;
  2. each derivation note (NOTE_START: `Derived by Syzygy`, an optional bracketed label, then `Evidence:`; or a bracketed label then
     `Evidence:`. A bare `Evidence:` is not a note) is cut out of its line, up to and including the first `revision <hex>` (and its
     full stop) within its sentence, or else to the first `.`, `!` or `?` followed by white space or the line's end, or else to the
     line's end, and kept as a basis; the population records how many notes were cut and their words (`notesCut`, `noteWords`). Then
     STRIP removes citation brackets, label markup and citation marks;
  3. a heading line (up to three spaces, one to six `#`, then a space or the line's end) is dropped, and remembered as the current
     heading at its level; a line such as `#define X 1` is not a heading;
  4. a table row (a line starting with `|`) is one sentence: its cells paired with the header row of its table, written
     `Table under "<heading>": <header 1>: <cell 1>; <header 2>: <cell 2>; ...`. A table is a run of `|` lines with only blank lines
     between them; its first row is its header, which is not itself a sentence, and a row of dashes and colons is dropped. A row
     with another number of cells than the header starts a new table and is its header. A heading that names Syzygy, or that
     still matches LEAKS after the scrub, is written as `""`;
  5. the rest is split into blocks at blank lines, each block into sentences after `.`, `!` or `?` followed by white space; a cut
     note stays in place as a marker until the split, then goes to the sentence it follows (a marker that opens a chunk belongs to the
     sentence before it; one inside a chunk to that chunk);
  6. a paragraph that opens `Computed by Syzygy` or `Derived by Syzygy` and names a revision is a scope basis: it is the basis of its own
     sentences and of every table row after it, up to the next heading at its heading's level or above (any heading, for a scope
     before the page's first heading), or the next page. Prose after it does not take it: only a note of its own shows a prose
     sentence's derivation;
  7. each sentence is scrubbed (SCRUB below); a sentence that still matches one of LEAKS is dropped as run chrome;
  8. a sentence under six words is dropped, and so is any sentence equal (case and white space folded) to an earlier one.
A sentence's basis (its own notes, then its scope bases) is kept in the sample and never sent to the checker.

Draw. Each population index i gets the key SHA-256(text digest + ":" + i); the sample is the `size` indices (default 300) with the
smallest keys, in key order.

Checker input. `checker-input` merges every arm's sample into one list under neutral ids (S0001, ...), ordered by
SHA-256(the samples' text digests joined + ":" + label + ":" + id), and holds only ids and sentences. The map back goes to --map-out.

Tally. For each arm, in its own sample order, the first CLAIM_COUNT (80) sentences the checker did not mark not-a-claim are counted. A
sentence with no verdict before the count is reached refuses the tally. A `not-found` sentence counts as `derivedShown`, not as an error,
when one of its bases shows its derivation completely (DERIVATION below) against the tally's --revision and --tree; it is then
counted, like `supported`, as a claim that is not an error, and the tally also splits it by an own note (`derivedShownByOwnNote`) or a
scope basis alone (`derivedShownByScope`). A `contradicted` sentence stays an error whatever its basis.

Derivation. A basis shows its derivation when all three hold:
  1. it names a rule and its version (DERIVATION): `by rule <name> version <n>`, `by rules <name> version <n>, <name> version <n>`,
     or `by rule(s) <name>[, <name>] each at version <n>`, where a rule name is lower-case words joined by hyphens;
  2. it names `revision <the --revision commit>`;
  3. every path it names in one of the five PATHS phrasings (`source path X;`, `declared in X,`, `file text of X at`, `line N of X,`,
     `lists a file at X;`) exists in the --tree and lies outside its `.git`. A path in any other phrasing is not checked, and a basis
     naming no path passes this condition.

Scrub. Before any grader or claim checker sees an answer or a sentence, SCRUB replaces each arm's words for itself and removes the
evidence-label markup; in answers, a match of LEAKS is replaced by `[...]`.

    python3 scripts/benchmark_claim_sample_v4.py sample <artifact> --label <X> [--size 300] --out <sample.json>
    python3 scripts/benchmark_claim_sample_v4.py checker-input <sample.json> [<sample.json> ...] --out <input.json> --map-out <map.json>
    python3 scripts/benchmark_claim_sample_v4.py tally <map.json> <checks.json> --samples <sample.json> [...] --revision <commit> --tree <dir>
    python3 scripts/benchmark_claim_sample_v4.py scrub-answers <answers.json> --out <scrubbed.json>
    python3 scripts/benchmark_claim_sample_v4.py --selftest

Nothing is sent anywhere and nothing is judged.
"""
import argparse
import hashlib
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from dossier_site_to_text import page_class  # noqa: E402

FORMAT = 'polaris-benchmark-claim-sample/4'
CLAIM_COUNT = 80
DEFAULT_SIZE = 300
VERDICTS = ('not-a-claim', 'supported', 'partly', 'contradicted', 'not-found')
FENCE = re.compile(r'^\s*(```|~~~)')
SPLIT = re.compile(r'(?<=[.!?])\s+')
CHROME_LINES = [re.compile(r'^\s*#')]
# Markup stripped from every line before anything else: citation brackets, evidence notes and label markup, and citation marks.
STRIP = [
    re.compile(r'\[\[\d+\][^\]]*\]'),
    re.compile(r'\[(Inferred|Observed|Unknown)\]\s*Evidence:.*?(?=\[\[|$)', re.I),
    re.compile(r'\[(Inferred|Observed|Unknown)\]', re.I),
    re.compile(r'\u2020\d*'),
]
SCRUB = [
    (re.compile(r'\[(Inferred|Observed|Unknown)\]\s*', re.I), ''),
    (re.compile(r'\b(?:(?:the|a|an|this|our)\s+)?(?:Polaris\s+)?(?:dossiers?|synthes[ie]s|write-?ups?)\b', re.I), 'the text'),
    (re.compile(r'\b(?:(?:the|a|an|this|our)\s+)?Polaris\b', re.I), 'the text'),
]
LABEL = r'\[(?:Inferred|Observed|Unknown)\]\s*'
NOTE_START = re.compile(rf'(?:\bDerived by Syzygy\s+(?:{LABEL})?|{LABEL})Evidence:\s*')
SENTENCE_END = re.compile(r'[.!?](?=\s|$)')
NOTE_END = re.compile(r'\brevision [0-9a-f]{7,40}\.?')
MARK = re.compile(r'\x00(\d+)\x00\.?')
SCOPE = re.compile(r'^(?:Computed|Derived) by Syzygy\b.*\brevision [0-9a-f]{7,40}\b')
ROW_RULE = re.compile(r'^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$')
PAGE_BREAK = '\x0c'
RULE_NAME = r'[a-z][a-z0-9]*(?:-[a-z0-9]+)+'
DERIVATION = re.compile(rf'\bby rules? {RULE_NAME} version \d+(?:, {RULE_NAME} version \d+)*|\bby rules? {RULE_NAME}(?:,? (?:and )?{RULE_NAME})*, each at version \d+')
PATHS = [re.compile(p) for p in (
    r'\bsource path (\S+?);', r'\bdeclared in (\S+?),', r'\bfile text of (\S+) at\b', r'\bline \d+ of (\S+?),', r'\blists a file at (\S+?);')]
LEAKS = [re.compile(p, re.I) for p in (
    r'\breview(s|er|ers|ed)?\b', r'\bverdicts?\b', r'\bscreen(ed|ing)?\b', r'\bwithheld\b', r'\bredact', r'\bevidence view\b',
    r'\bstale-packet\b', r'\bcitations?\b', r'\bthe run\b', r'\bauthoring\b')]


def is_navigation(root: pathlib.Path, file: pathlib.Path) -> bool:
    return page_class(str(file.relative_to(root).with_suffix('.html'))) == 'navigation'


def artifact_text(path: pathlib.Path) -> str:
    files = [path] if path.is_file() else sorted(p for p in path.rglob('*.md') if p.is_file() and not is_navigation(path, p))
    if not files:
        raise SystemExit(f'no Markdown text under {path}')
    return f'\n{PAGE_BREAK}\n'.join(f.read_text(encoding='utf-8') for f in files)


def scrub(text: str) -> str:
    for pattern, replacement in SCRUB:
        # A replacement is capitalized where a sentence starts (the text's start, or after `.`, `!`, `?` or `:` and white space).
        text = pattern.sub(lambda m: replacement[:1].upper() + replacement[1:]
                           if replacement and re.search(r'(?:^|[.!?:]\s+)$', m.string[:m.start()]) else replacement, text)
    return text


def leaks(text: str) -> bool:
    return any(pattern.search(text) for pattern in LEAKS)


def cut_notes(line: str, notes: list) -> str:
    """Cut every derivation note out of a line, append it to notes, and leave a marker where it stood."""
    out, at = [], 0
    while True:
        start = NOTE_START.search(line, at)
        if start is None:
            out.append(line[at:])
            return ''.join(out)
        sent_end = SENTENCE_END.search(line, start.end())
        rev_end = NOTE_END.search(line, start.end())
        end = rev_end if rev_end is not None and (sent_end is None or rev_end.end() <= sent_end.end()) else sent_end
        stop = end.end() if end is not None else len(line)
        out.append(line[at:start.start()])
        out.append(f' \x00{len(notes)}\x00. ')
        notes.append(' '.join(line[start.start():stop].split()))
        at = stop


def row_cells(line: str) -> list:
    inner = line.strip()[1:]
    if inner.endswith('|') and not inner.endswith('\\|'):
        inner = inner[:-1]
    return [cell.strip() for cell in inner.split('|')]


def finish(sentence: str, basis: list, out: list, seen: set) -> None:
    sentence = scrub(' '.join(sentence.split()).strip().lstrip('-*> ').strip())
    if leaks(sentence) or len(sentence.split()) < 6:
        return
    folded = ' '.join(sentence.lower().split())
    if folded in seen:
        return
    seen.add(folded)
    out.append({'text': sentence, 'basis': basis})


def population_with_basis(text: str, stats: dict | None = None) -> list:
    """Every sentence of the population, in text order, each with its basis (the notes cut from it, then its scope bases). With
    stats, also count the notes cut and their words."""
    notes, out, seen = [], [], set()
    headings = []            # (level, text) for the open headings, outermost first
    scopes = []              # (heading level, basis) for the open scope bases
    header, fenced, block = None, False, []

    def flush_block():
        if not block:
            return
        flat = ' '.join(' '.join(block).split())
        block.clear()
        scope = []
        if SCOPE.match(MARK.sub('', flat)):
            scope = [' '.join(MARK.sub('', flat).split())]
            scopes.append((headings[-1][0] if headings else 0, scope[0]))
        chunks = SPLIT.split(flat)
        pending = []
        for chunk in chunks:
            lead = re.match(r'^(?:\s*\x00\d+\x00\.?)+', chunk)
            if lead and pending:
                pending[-1][1].extend(notes[int(n)] for n in MARK.findall(lead.group(0)))
                chunk = chunk[lead.end():]
            own = [notes[int(n)] for n in MARK.findall(chunk)]
            chunk = MARK.sub('', chunk)
            if chunk.strip():
                pending.append((chunk, own))
            elif own and pending:
                pending[-1][1].extend(own)
        for chunk, own in pending:
            finish(chunk, own + scope, out, seen)

    for raw in text.split('\n'):
        if raw.strip(' \t\r') == PAGE_BREAK:
            flush_block()
            headings.clear(); scopes.clear(); header = None; fenced = False
            continue
        if FENCE.match(raw):
            fenced = not fenced
            flush_block()
            continue
        if fenced:
            continue
        line = cut_notes(raw, notes)
        for pattern in STRIP:
            line = pattern.sub('', line)
        heading = re.match(r'^\s{0,3}(#{1,6})(?:[ \t]+(.*))?$', line)
        if heading:
            flush_block()
            level = len(heading.group(1))
            while headings and headings[-1][0] >= level:
                headings.pop()
            scopes[:] = [scope for scope in scopes if 0 < scope[0] < level]
            headings.append((level, MARK.sub('', heading.group(2) or '').strip()))
            header = None
            continue
        if line.strip().startswith('|'):
            flush_block()
            if ROW_RULE.match(MARK.sub('', line)):
                continue
            own = [notes[int(n)] for n in MARK.findall(line)]
            cells = row_cells(MARK.sub('', line))
            if header is None or len(cells) != len(header):
                header = cells
                continue
            pairs = '; '.join(f'{name}: {cell}' if name else cell for name, cell in zip(header + [''] * len(cells), cells) if cell)
            title = headings[-1][1] if headings else ''
            if 'syzygy' in title.lower() or leaks(scrub(title)):
                title = ''
            finish(f'Table under "{title}": {pairs}', own + [basis for _, basis in scopes], out, seen)
            continue
        if not line.strip():
            flush_block()
            continue
        header = None
        block.append(line)
    flush_block()
    if stats is not None:
        stats['notesCut'] = len(notes)
        stats['noteWords'] = sum(len(note.split()) for note in notes)
    return out


def population(text: str) -> list:
    return [item['text'] for item in population_with_basis(text)]


def draw(text: str, size: int) -> dict:
    stats = {}
    items = population_with_basis(text, stats)
    digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
    keyed = sorted(range(len(items)), key=lambda i: hashlib.sha256(f'{digest}:{i}'.encode()).hexdigest())[:size]
    return {'textSha256': digest, 'population': len(items), 'size': size, **stats,
            'sample': [{'id': f'{n + 1:03d}', 'sentenceIndex': i, 'text': items[i]['text'], 'basis': items[i]['basis']} for n, i in enumerate(keyed)]}


def shows_derivation(basis: str, revision: str, tree: pathlib.Path) -> bool:
    """A basis shows its derivation: a rule with its version, the pinned revision, and every path it names present in the tree."""
    if not DERIVATION.search(basis) or not re.search(rf'\brevision {re.escape(revision)}\b', basis):
        return False
    for pattern in PATHS:
        for named in pattern.findall(basis):
            target = (tree / named).resolve()
            inside = target == tree.resolve() or tree.resolve() in target.parents
            if not inside or not target.exists() or '.git' in target.relative_to(tree.resolve()).parts:
                return False
    return True


def scrub_answers(data: dict) -> dict:
    def clean(value):
        if isinstance(value, str):
            value = scrub(value)
            for pattern in LEAKS:
                value = pattern.sub('[...]', value)
            return value
        if isinstance(value, list):
            return [clean(v) for v in value]
        if isinstance(value, dict):
            return {k: clean(v) for k, v in value.items()}
        return value
    return clean(data)


def checker_input(samples: list) -> tuple:
    """One interleaved list of every arm's sentences under neutral ids, and the map back."""
    labels = [sample['label'] for sample in samples]
    if len(set(labels)) != len(labels):
        raise SystemExit('two samples share a label')
    joined = '+'.join(sample['textSha256'] for sample in samples)
    rows = [(hashlib.sha256(f"{joined}:{sample['label']}:{item['id']}".encode()).hexdigest(), sample['label'], item)
            for sample in samples for item in sample['sample']]
    rows.sort(key=lambda row: row[0])
    sentences, mapping = [], {}
    for n, (_, label, item) in enumerate(rows):
        neutral = f'S{n + 1:04d}'
        sentences.append({'id': neutral, 'text': item['text']})
        mapping[neutral] = {'label': label, 'id': item['id']}
    order = {sample['label']: [item['id'] for item in sample['sample']] for sample in samples}
    return {'sentences': sentences}, {'format': FORMAT, 'map': mapping, 'order': order}


def tally(mapping: dict, checks: list, samples: list = (), revision: str = '', tree: pathlib.Path = pathlib.Path('.')) -> dict:
    """Per arm, count the first CLAIM_COUNT claims in that arm's sample order; a not-found claim whose basis shows its derivation is
    derivedShown."""
    bases = {(sample['label'], item['id']): item.get('basis', []) for sample in samples for item in sample['sample']}
    if samples and not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise SystemExit('--revision must be a full commit id')
    by_arm = {}
    for check in checks:
        if check.get('id') not in mapping['map']:
            raise SystemExit(f"a check names an id outside the input: {check.get('id')!r}")
        if check.get('verdict') not in VERDICTS:
            raise SystemExit(f"unknown verdict {check.get('verdict')!r}")
        where = mapping['map'][check['id']]
        by_arm.setdefault(where['label'], {})[where['id']] = check['verdict']
    key = {'supported': 'supported', 'partly': 'partly', 'contradicted': 'contradicted', 'not-found': 'notFound'}
    out = {}
    for label, ids in mapping['order'].items():
        verdicts = by_arm.get(label, {})
        if samples and any((label, item_id) not in bases for item_id in ids):
            raise SystemExit(f'{label}: the samples given do not hold every sentence of the map')
        result = {'sampled': 0, 'supported': 0, 'partly': 0, 'contradicted': 0, 'notFound': 0, 'derivedShown': 0, 'derivedShownByOwnNote': 0,
                  'derivedShownByScope': 0, 'notAClaim': 0, 'checked': 0, 'size': len(ids)}
        for item_id in ids:
            if result['sampled'] == CLAIM_COUNT:
                break
            if item_id not in verdicts:
                raise SystemExit(f'{label}: sentence {item_id} has no verdict before {CLAIM_COUNT} claims were counted')
            result['checked'] += 1
            if verdicts[item_id] == 'not-a-claim':
                result['notAClaim'] += 1
                continue
            result['sampled'] += 1
            shown = [b for b in bases.get((label, item_id), []) if verdicts[item_id] == 'not-found' and shows_derivation(b, revision, tree)]
            if shown:
                result['derivedShown'] += 1
                result['derivedShownByOwnNote' if any(NOTE_START.match(b) for b in shown) else 'derivedShownByScope'] += 1
            else:
                result[key[verdicts[item_id]]] += 1
        out[label] = result
    return out


def selftest() -> int:
    failures = []
    body = ' '.join(f'Sentence number {i} has six words here.' for i in range(400))
    text = ('# A heading line with many words in it\n\n[[1]\u2020 2: src/x.c, lines 1-2]\n\n'
            '[Inferred] Evidence: label Inferred; claim-block kind anchored.\n\n'
            'The dossier says the server is single threaded today. Its reviewer continued across revisions here.\n\n'
            '```\nfenced words one two three four five\n```\n\n' + body + '\n\n' + 'Sentence number 3 has six words here.')
    pop = population(text)
    if len(pop) != 401:
        failures.append(f'population {len(pop)}, expected 401')
    if any('heading' in s or 'src/x.c' in s or 'Evidence' in s or 'fenced' in s or 'reviewer' in s for s in pop):
        failures.append('a heading, citation, evidence line, fenced line or leaking sentence was kept')
    if 'The text says the server is single threaded today.' not in pop:
        failures.append('the self-reference was not scrubbed')
    result = draw(text, 300)
    indices = [item['sentenceIndex'] for item in result['sample']]
    if len(indices) != 300 or len(set(indices)) != 300:
        failures.append('the draw is not 300 distinct sentences')
    if max(indices) < 380 or min(indices) > 20:
        failures.append('the draw does not reach both ends of the text')
    if draw(text, 300) != result:
        failures.append('the draw is not repeatable')
    if draw(text + '\n\nOne more sentence with six words.', 300)['sample'] == result['sample']:
        failures.append('the draw does not move with the text')
    scrubbed = scrub_answers({'answers': [{'id': 'a', 'answer': 'Per the Polaris dossier, after review the [Observed] value is 3.'}]})
    if scrubbed['answers'][0]['answer'] != 'Per the text, after [...] the value is 3.':
        failures.append(f"scrub-answers gave {scrubbed['answers'][0]['answer']!r}")
    one = {'label': 'p', 'textSha256': 'a', 'sample': [{'id': f'{n:03d}', 'text': f'p{n}'} for n in range(1, 101)]}
    two = {'label': 'q', 'textSha256': 'b', 'sample': [{'id': f'{n:03d}', 'text': f'q{n}'} for n in range(1, 31)]}
    given, mapping = checker_input([one, two])
    if len(given['sentences']) != 130 or set(given['sentences'][0]) != {'id', 'text'}:
        failures.append('the checker input is not 130 sentences of id and text alone')
    if [mapping['map'][s['id']]['label'] for s in given['sentences'][:30]].count('q') in (0, 30):
        failures.append('the checker input is not interleaved')
    verdict = lambda label, n: 'not-a-claim' if n % 5 == 0 else ('contradicted' if (label, n) == ('p', 7) else 'supported')
    checks = [{'id': s['id'], 'verdict': verdict(mapping['map'][s['id']]['label'], int(mapping['map'][s['id']]['id']))} for s in given['sentences']]
    counted = tally(mapping, checks)
    if (counted['p']['sampled'], counted['p']['contradicted'], counted['p']['notAClaim'], counted['p']['checked']) != (80, 1, 19, 99):
        failures.append(f"tally p gave {counted['p']}")
    if (counted['q']['sampled'], counted['q']['checked'], counted['q']['size']) != (24, 30, 30):
        failures.append(f"tally q gave {counted['q']}")
    missing = [c for c in checks if mapping['map'][c['id']] != {'label': 'p', 'id': '050'}]
    try:
        tally(mapping, missing)
        failures.append('a tally with a sentence unmarked before the count was accepted')
    except SystemExit:
        pass
    late = [c for c in checks if mapping['map'][c['id']] != {'label': 'p', 'id': '100'}]
    if tally(mapping, late)['p']['sampled'] != 80:
        failures.append('a sentence past the count was required')
    nav = pathlib.Path(__file__).resolve().parent
    if not is_navigation(nav, nav / 'contents.md') or is_navigation(nav, nav / 'index.md'):
        failures.append('navigation pages are not recognized')
    failures.extend(selftest_v4())
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


REV = 'a' * 40
SITE = (
    '# Size and coverage\n\n'
    f'Computed by Syzygy at this render from the tree at revision {REV}, by rules first-party-bytes version 1, with no model.\n\n'
    '## Partition\n\n| Part | Files | Bytes\n\n| src/ (own files) | 217 | at least 8307908\n\n| tests/ | 3 | 57661\n\n'
    '# Units\n\n'
    f'Computed by Syzygy from the tree at revision {REV}, by rule top-level-unit version 1.\n\n'
    '- Repository root: 22 files at the root. Derived by Syzygy Evidence: label Observed; derived by Syzygy by rule top-level-unit '
    f'version 1; source path src; record sha256:00; current for revision {REV}. The server keeps one event loop per process here.\n\n'
    '#define POOL_MAX_SIZE 1024 in the header file Derived by Syzygy Evidence: label Observed; line 3 of src/server.h, blob 00; '
    f'read by Syzygy by rule limit-default version 1 at revision {REV}.\n\n'
    'The parser reads every request line before it dispatches a command.\n'
    '\f\n'
    'A page with no heading at all states the client retries twice.\n\n'
    '| Path | Purpose |\n|---|:---:|\n| src/server.c | the event loop and the command table |\n'
)


def selftest_v4() -> list:
    """Version 4's own cases: table headers, note custody, scope bases, page breaks, the derived-shown rule and a bare Polaris."""
    import tempfile
    failures = []
    items = population_with_basis(SITE)
    by_text = {item['text']: item['basis'] for item in items}
    row = 'Table under "Partition": Part: src/ (own files); Files: 217; Bytes: at least 8307908'
    if row not in by_text:
        failures.append(f'a table row was not paired with its header: {[i["text"] for i in items]}')
    if any(text.startswith('Table under "Partition": Part: Part') or text == 'Part | Files | Bytes' for text in by_text):
        failures.append('a header row was kept as a sentence')
    if not any('first-party-bytes' in b for b in by_text.get(row, [])):
        failures.append('a table row did not take its scope basis')
    root = 'Repository root: 22 files at the root.'
    if root not in by_text or len(by_text[root]) != 1 or 'top-level-unit' not in by_text[root][0]:
        failures.append(f'a note did not go to the sentence it follows: {by_text.get(root)}')
    parser_line = 'The parser reads every request line before it dispatches a command.'
    if by_text.get(parser_line) != []:
        failures.append(f'a prose sentence took a scope basis: {by_text.get(parser_line)}')
    loop = 'The server keeps one event loop per process here.'
    if loop not in by_text or by_text[loop]:
        failures.append(f'a note leaked to the sentence after it, or a scope crossed a heading: {by_text.get(loop)}')
    define = '#define POOL_MAX_SIZE 1024 in the header file'
    if define not in by_text or len(by_text[define]) != 1:
        failures.append(f'a note inside a chunk did not stay with it: {by_text.get(define)}')
    if any('Evidence' in text or 'revision' in text and 'Computed' not in text for text in by_text):
        failures.append('a note stayed in a sentence')
    if by_text.get('A page with no heading at all states the client retries twice.') != []:
        failures.append('a scope crossed a page break')
    if 'Table under "": Path: src/server.c; Purpose: the event loop and the command table' not in by_text:
        failures.append(f'a Markdown table row with a rule line was not paired: {[t for t in by_text if t.startswith("Table")]}')
    bounds = population_with_basis(
        f'# Page\n\nComputed by Syzygy from the tree at revision {REV}, by rule first-party-bytes version 1.\n\n'
        '## Computed part\n\n| Part | Files\n\n| src/ alone here | 217 files in all\n\n'
        '# Next page section\n\n| Part | Files\n\n| docs/ alone here | 12 files in all\n\n'
        f'Computed by Syzygy from the tree at revision {REV}, by rule first-party-bytes version 1.\n\n'
        '| Part | Files\n\n| tests/ alone here | 3 files in all\n\f\n| Part | Files\n\n| lib/ alone here | 4 files in all\n\n'
        f'Computed by Syzygy before any heading at revision {REV}, by rule size-tier version 1.\n\n'
        '# First heading\n\n| Part | Files\n\n| bin/ alone here | 5 files in all\n\n'
        '| A | B\n\n| a1 cell words here | b1 cell words here\n\n| C | D | E\n\n| c1 more words | d1 more words | e1 more words\n\n'
        '# Derived by Syzygy: top-level directories\n\n| Part | Files\n\n| etc/ alone here | 6 files in all\n\n'
        '```\nunclosed fence\n\f\nThe page after an unclosed fence is still read in full.\n\n'
        'Evidence: the tests show the client retries twice. The pool holds at most ten connections by default.\n\n'
        f'The cache holds at most 100 keys in memory. Derived by Syzygy Evidence: label Observed; no revision named here. The next sentence stands alone in this paragraph.\n\n'
        f'The queue holds at most 64 jobs in flight. Derived by Syzygy Evidence: label Observed; no revision here either. The following sentence names revision {REV} in plain prose.\n')
    basis_of = {item['text']: item['basis'] for item in bounds}
    def row_basis(prefix):
        return next((b for t, b in basis_of.items() if prefix in t), None)
    if not row_basis('src/ alone here'):
        failures.append('a row under a sub-heading of the scope lost its basis')
    if row_basis('docs/ alone here') != []:
        failures.append('a scope crossed a same-level heading')
    if not row_basis('tests/ alone here') or row_basis('lib/ alone here') != []:
        failures.append('a scope crossed a page break')
    if row_basis('bin/ alone here') != []:
        failures.append('a scope before any heading crossed a heading')
    if not any(t.endswith('C: c1 more words; D: d1 more words; E: e1 more words') for t in basis_of):
        failures.append('a table of another width took the previous header')
    if not any(t.startswith('Table under "": Part: etc/') for t in basis_of):
        failures.append('a heading naming Syzygy reached a row')
    if 'The page after an unclosed fence is still read in full.' not in basis_of:
        failures.append('a fence left open on one page hid the next page')
    if 'The pool holds at most ten connections by default.' not in basis_of or 'Evidence: the tests show the client retries twice.' not in basis_of:
        failures.append('a bare Evidence: was cut as a note')
    if basis_of.get('The next sentence stands alone in this paragraph.') != [] or len(basis_of.get('The cache holds at most 100 keys in memory.', [])) != 1:
        failures.append('a note with no revision did not end at its sentence end')
    if (basis_of.get(f'The following sentence names revision {REV} in plain prose.') != []
            or len(basis_of.get('The queue holds at most 64 jobs in flight.', [])) != 1):
        failures.append('a revisionless note swallowed a following sentence that named a revision')
    counted = {}
    population_with_basis(SITE, counted)
    if counted != {'notesCut': 2, 'noteWords': 46}:  # two notes of 23 words each, counted by hand
        failures.append(f'note counts are wrong: {counted}')
    if scrub('Polaris explains the server loop in detail.') != 'The text explains the server loop in detail.':
        failures.append(f"a bare 'Polaris' was not scrubbed: {scrub('Polaris explains the server loop in detail.')!r}")
    if scrub('It is as Polaris says.') != 'It is as the text says.':
        failures.append('a bare lower-case-context Polaris was not scrubbed')
    with tempfile.TemporaryDirectory() as scratch:
        tree = pathlib.Path(scratch)
        (tree / 'src').mkdir()
        (tree / 'src' / 'server.h').write_text('x', encoding='utf-8')
        note = by_text[define][0]
        cases = {
            'complete': (note, True),
            'other revision': (note.replace(REV, 'b' * 40), False),
            'no rule': (note.replace('rule limit-default version 1', 'a reading'), False),
            'no version': (note.replace(' version 1', ''), False),
            'missing path': (note.replace('src/server.h', 'src/absent.h'), False),
            'path outside the tree': (note.replace('src/server.h', '../server.h'), False),
            'scope basis': (by_text[row][-1], True),
            'rules list': (f'Computed by Syzygy from the tree at revision {REV}, read by rule github-actions-workflow, each at version 1.', True),
        }
        for name, (basis, expected) in cases.items():
            if shows_derivation(basis, REV, tree) != expected:
                failures.append(f'derivation {name}: expected {expected}')
        (tree / 'docs').mkdir()
        (tree / 'docs' / 'a.md').write_text('x', encoding='utf-8')
        (tree / '.git').mkdir()
        (tree / '.git' / 'config').write_text('x', encoding='utf-8')
        phrasings = {
            'source path': (f'Evidence: label Observed; derived by Syzygy by rule top-level-unit version 1; source path docs; current for revision {REV}.', 'docs', 'nodir'),
            'declared in': (f'Evidence: label Inferred; declared in docs/a.md, lines 1 to 2; read by Syzygy by rule github-actions-workflow version 1 at revision {REV}.', 'docs/a.md', 'docs/b.md'),
            'file text of': (f'Evidence: label Observed; the identifier token occurs in the file text of docs/a.md at line 3; read by Syzygy by rule doc-reference version 1 at revision {REV}.', 'docs/a.md', 'docs/b.md'),
            'lists a file at': (f'Evidence: label Observed; the pinned tree lists a file at docs/a.md; read by Syzygy by rule doc-reference version 1 at revision {REV}.', 'docs/a.md', 'docs/b.md'),
        }
        for name, (basis, present, absent) in phrasings.items():
            if not shows_derivation(basis, REV, tree) or shows_derivation(basis.replace(present, absent), REV, tree):
                failures.append(f'derivation phrasing {name!r} is not checked')
        if shows_derivation(f'Evidence: line 1 of .git/config, blob 0; read by Syzygy by rule limit-default version 1 at revision {REV}.', REV, tree):
            failures.append('a path under .git was accepted')
        if shows_derivation(f'As a rule of thumb version 2 is used; see revision {REV}.', REV, tree):
            failures.append('ordinary prose about a rule passed as a derivation')
        if shows_derivation(f'The size was set by rule sizing version 2 at revision {REV}.', REV, tree):
            failures.append('a rule name that is not hyphenated passed as a derivation')
        sample = {'label': 'p', 'textSha256': 'c', 'sample': [
            {'id': f'{n:03d}', 'text': f'p{n}', 'basis': [note] if n <= 3 else [by_text[row][-1]] if n == 4 else []} for n in range(1, 81)]}
        given, mapping = checker_input([sample])
        verdict = {'001': 'not-found', '002': 'contradicted', '003': 'supported', '004': 'not-found', '005': 'not-found'}
        checks = [{'id': s['id'], 'verdict': verdict.get(mapping['map'][s['id']]['id'], 'supported')} for s in given['sentences']]
        counted = tally(mapping, checks, [sample], REV, tree)['p']
        if (counted['derivedShown'], counted['derivedShownByOwnNote'], counted['derivedShownByScope'], counted['contradicted'], counted['notFound'],
                counted['sampled']) != (2, 1, 1, 1, 1, 80):
            failures.append(f'derived-shown tally gave {counted}')
        if tally(mapping, checks, [sample], 'b' * 40, tree)['p']['derivedShown'] != 0:
            failures.append('a basis at another revision was counted as derived-shown')
        try:
            tally(mapping, checks, [{**sample, 'sample': sample['sample'][1:]}], REV, tree)
            failures.append('a tally whose samples lack a mapped sentence was accepted')
        except SystemExit:
            pass
    return failures


def main() -> int:
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = parser.add_subparsers(dest='command', required=True)
    s = sub.add_parser('sample')
    s.add_argument('artifact')
    s.add_argument('--label', required=True)
    s.add_argument('--size', type=int, default=DEFAULT_SIZE)
    s.add_argument('--out', required=True)
    c = sub.add_parser('checker-input')
    c.add_argument('samples', nargs='+')
    c.add_argument('--out', required=True)
    c.add_argument('--map-out', required=True)
    t = sub.add_parser('tally')
    t.add_argument('map')
    t.add_argument('checks')
    t.add_argument('--samples', nargs='+', required=True)
    t.add_argument('--revision', required=True)
    t.add_argument('--tree', required=True)
    a = sub.add_parser('scrub-answers')
    a.add_argument('answers')
    a.add_argument('--out', required=True)
    args = parser.parse_args()
    read = lambda path: json.loads(pathlib.Path(path).read_text(encoding='utf-8'))
    write = lambda path, value: pathlib.Path(path).write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    if args.command == 'sample':
        if args.size < CLAIM_COUNT:
            parser.error(f'--size is at least {CLAIM_COUNT}')
        result = {'format': FORMAT, 'label': args.label, **draw(artifact_text(pathlib.Path(args.artifact)), args.size)}
        write(args.out, result)
        print(json.dumps({k: result[k] for k in ('label', 'textSha256', 'population', 'size')} | {'drawn': len(result['sample'])}))
    elif args.command == 'checker-input':
        given, mapping = checker_input([read(path) for path in args.samples])
        write(args.out, given)
        write(args.map_out, mapping)
        print(json.dumps({'sentences': len(given['sentences'])}))
    elif args.command == 'tally':
        tree = pathlib.Path(args.tree)
        if not tree.is_dir():
            parser.error('--tree is not a directory')
        print(json.dumps(tally(read(args.map), read(args.checks), [read(path) for path in args.samples], args.revision, tree)))
    else:
        write(args.out, scrub_answers(read(args.answers)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
