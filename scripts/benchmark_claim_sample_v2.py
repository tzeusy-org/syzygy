#!/usr/bin/env python3
"""Benchmark protocol version 2: the blind scrub, the whole-text claim draw and the claim tally (syzygy-5dhm.143).

The protocol is docs/polaris-generation/BENCHMARK-v2.md; this file is frozen with it. Version 1's sampler
(scripts/benchmark_claim_sample.py) stays as it was frozen.

Population. An artifact is a Markdown file or a directory of `.md` files, read in sorted path order. Its claim population is built
in this order, every rule applied to every arm alike:
  1. lines inside code fences are dropped;
  2. STRIP removes citation brackets, evidence notes, label markup and citation marks from each line; then heading lines (starting
     with `#`, CHROME_LINES) are dropped;
  3. the rest is split into blocks at blank lines, each block into sentences after `.`, `!` or `?` followed by white space;
  4. each sentence is scrubbed (SCRUB below); a sentence that still matches one of LEAKS is dropped as run chrome;
  5. a sentence under six words is dropped, and so is any sentence equal (case and white space folded) to an earlier one.

Draw. Each population index i gets the key SHA-256(text digest + ":" + i); the sample is the `size` indices (default 300) with the
smallest keys, in key order. The draw is spread over the whole text, and its order is the order the checker works in. The tally
counts the first CLAIM_COUNT (80) sentences in that order that the checker did not mark not-a-claim.

Scrub. Before any grader or claim checker sees an answer or a sentence, SCRUB replaces each arm's words for itself and removes the
evidence-label markup; in answers, a word in LEAKS is replaced by `[...]`.

    python3 scripts/benchmark_claim_sample_v2.py sample <artifact> --label <X> [--size 300] --out <sample.json>
    python3 scripts/benchmark_claim_sample_v2.py scrub-answers <answers.json> --out <scrubbed.json>
    python3 scripts/benchmark_claim_sample_v2.py tally <sample.json> <checks.json> [--label <key in checks>]
    python3 scripts/benchmark_claim_sample_v2.py --selftest

Nothing is sent anywhere and nothing is judged.
"""
import argparse
import hashlib
import json
import pathlib
import re
import sys

FORMAT = 'polaris-benchmark-claim-sample/2'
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
LEAKS = [re.compile(p, re.I) for p in (
    r'\breview(s|er|ers|ed)?\b', r'\bverdicts?\b', r'\bscreen(ed|ing)?\b', r'\bwithheld\b', r'\bredact', r'\bevidence view\b',
    r'\bstale-packet\b', r'\bcitations?\b', r'\bthe run\b', r'\bauthoring\b')]


def artifact_text(path: pathlib.Path) -> str:
    files = [path] if path.is_file() else sorted(p for p in path.rglob('*.md') if p.is_file())
    if not files:
        raise SystemExit(f'no Markdown text under {path}')
    return '\n'.join(f.read_text(encoding='utf-8') for f in files)


def scrub(text: str) -> str:
    for pattern, replacement in SCRUB:
        # A replacement keeps the capital of the words it replaces.
        text = pattern.sub(lambda m: replacement[:1].upper() + replacement[1:] if replacement and m.group(0)[:1].isupper() else replacement, text)
    return text


def leaks(text: str) -> bool:
    return any(pattern.search(text) for pattern in LEAKS)


def population(text: str) -> list:
    kept, fenced = [], False
    for line in text.split('\n'):
        if FENCE.match(line):
            fenced = not fenced
            kept.append('')
            continue
        for pattern in STRIP:
            line = pattern.sub('', line)
        kept.append('' if fenced or any(p.search(line) for p in CHROME_LINES) else line)
    out, seen = [], set()
    for block in re.split(r'\n\s*\n', '\n'.join(kept)):
        flat = ' '.join(block.split())
        for sentence in SPLIT.split(flat):
            sentence = scrub(sentence.strip().lstrip('-*> ').strip())
            if leaks(sentence) or len(sentence.split()) < 6:
                continue
            folded = ' '.join(sentence.lower().split())
            if folded in seen:
                continue
            seen.add(folded)
            out.append(sentence)
    return out


def draw(text: str, size: int) -> dict:
    sentences = population(text)
    digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
    keyed = sorted(range(len(sentences)), key=lambda i: hashlib.sha256(f'{digest}:{i}'.encode()).hexdigest())[:size]
    return {'textSha256': digest, 'population': len(sentences), 'size': size,
            'sample': [{'id': f'{n + 1:03d}', 'sentenceIndex': i, 'text': sentences[i]} for n, i in enumerate(keyed)]}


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


def tally(sample: dict, checks: list) -> dict:
    """Count the first CLAIM_COUNT claims in sample order; refuse checks that do not cover the sample in order."""
    ids = [item['id'] for item in sample['sample']]
    marked = [c['id'] for c in checks]
    if marked != ids[:len(marked)]:
        raise SystemExit('the checks do not follow the sample order')
    out = {'sampled': 0, 'supported': 0, 'partly': 0, 'contradicted': 0, 'notFound': 0, 'notAClaim': 0, 'checked': 0}
    key = {'supported': 'supported', 'partly': 'partly', 'contradicted': 'contradicted', 'not-found': 'notFound'}
    for check in checks:
        if out['sampled'] == CLAIM_COUNT:
            break
        verdict = check['verdict']
        if verdict not in VERDICTS:
            raise SystemExit(f'unknown verdict {verdict!r}')
        out['checked'] += 1
        if verdict == 'not-a-claim':
            out['notAClaim'] += 1
            continue
        out['sampled'] += 1
        out[key[verdict]] += 1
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
    sample = {'sample': [{'id': f'{n:03d}'} for n in range(1, 101)]}
    checks = [{'id': f'{n:03d}', 'verdict': 'not-a-claim' if n % 5 == 0 else ('contradicted' if n == 7 else 'supported')} for n in range(1, 101)]
    counted = tally(sample, checks)
    if (counted['sampled'], counted['contradicted'], counted['notAClaim'], counted['checked']) != (80, 1, 19, 99):
        failures.append(f'tally gave {counted}')
    try:
        tally(sample, checks[1:])
        failures.append('a tally out of sample order was accepted')
    except SystemExit:
        pass
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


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
    a = sub.add_parser('scrub-answers')
    a.add_argument('answers')
    a.add_argument('--out', required=True)
    t = sub.add_parser('tally')
    t.add_argument('sample')
    t.add_argument('checks')
    t.add_argument('--label')
    args = parser.parse_args()
    if args.command == 'sample':
        if args.size < CLAIM_COUNT:
            parser.error(f'--size is at least {CLAIM_COUNT}')
        result = {'format': FORMAT, 'label': args.label, **draw(artifact_text(pathlib.Path(args.artifact)), args.size)}
        pathlib.Path(args.out).write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        print(json.dumps({k: result[k] for k in ('label', 'textSha256', 'population', 'size')} | {'drawn': len(result['sample'])}))
    elif args.command == 'scrub-answers':
        data = json.loads(pathlib.Path(args.answers).read_text(encoding='utf-8'))
        pathlib.Path(args.out).write_text(json.dumps(scrub_answers(data), indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    else:
        sample = json.loads(pathlib.Path(args.sample).read_text(encoding='utf-8'))
        checks = json.loads(pathlib.Path(args.checks).read_text(encoding='utf-8'))
        print(json.dumps(tally(sample, checks[args.label] if args.label else checks)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
