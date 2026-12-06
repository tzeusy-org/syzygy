#!/usr/bin/env python3
"""Draw a benchmark claim sample from one artifact's text (pursuit 2026-11-21b R1 slice 3, syzygy-5dhm.83).

The protocol is docs/polaris-generation/BENCHMARK.md. The artifact is a Markdown file or a directory of `.md` files (read in sorted
path order). Its sentences are the runs of prose outside code fences, split after `.`, `!` or `?` followed by white space, keeping those
of six words or more. The draw is fixed-step: step = max(1, sentences // count), offset = the first eight hex digits of the SHA-256 of
the concatenated text, as an integer, modulo step; the sample is sentences offset, offset + step, ... up to `count`. A checker skips the
sentences it marks not-a-claim and counts the first forty claims in sample order, so `count` (default 80) is drawn above the floor.

    python3 scripts/benchmark_claim_sample.py <artifact> --label <X> [--count 80] --out <sample.json>
    python3 scripts/benchmark_claim_sample.py --selftest

The output names the artifact by its digest, the sentence population, the step and the offset, so the draw can be repeated. Nothing is
sent anywhere and nothing is judged.
"""
import argparse
import hashlib
import json
import pathlib
import re
import sys

FORMAT = 'polaris-benchmark-claim-sample/1'
FENCE = re.compile(r'^\s*(```|~~~)')
SPLIT = re.compile(r'(?<=[.!?])\s+')


def artifact_text(path: pathlib.Path) -> str:
    files = [path] if path.is_file() else sorted(p for p in path.rglob('*.md') if p.is_file())
    if not files:
        raise SystemExit(f'no Markdown text under {path}')
    return '\n'.join(f.read_text(encoding='utf-8') for f in files)


def sentences(text: str) -> list:
    prose, fenced = [], False
    for line in text.split('\n'):
        if FENCE.match(line):
            fenced = not fenced
            continue
        prose.append('' if fenced else line)
    out = []
    for block in re.split(r'\n\s*\n', '\n'.join(prose)):
        flat = ' '.join(block.split())
        for sentence in SPLIT.split(flat):
            sentence = sentence.strip().lstrip('#-*> ').strip()
            if len(sentence.split()) >= 6:
                out.append(sentence)
    return out


def draw(text: str, count: int) -> dict:
    population = sentences(text)
    digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
    step = max(1, len(population) // count)
    offset = int(digest[:8], 16) % step
    picked = [(index, population[index]) for index in range(offset, len(population), step)][:count]
    return {'textSha256': digest, 'sentences': len(population), 'step': step, 'offset': offset,
            'sample': [{'id': f'{n + 1:03d}', 'sentenceIndex': index, 'text': sentence} for n, (index, sentence) in enumerate(picked)]}


def selftest() -> int:
    text = '# T\n\nOne two three four five six. Short one.\n\n```\nfenced words one two three four five\n```\n' + \
        ' '.join(f'Sentence number {i} has six words here.' for i in range(200))
    result = draw(text, 80)
    failures = []
    if result['sentences'] != 201:
        failures.append(f"population {result['sentences']}, expected 201")
    if any('fenced' in item['text'] for item in result['sample']) or any('Short one' in s for s in sentences(text)):
        failures.append('a fenced or short sentence was kept')
    if result['step'] != 2 or len(result['sample']) != 80:
        failures.append(f"step {result['step']} and {len(result['sample'])} drawn, expected 2 and 80")
    if draw(text, 80) != result:
        failures.append('the draw is not repeatable')
    if draw(text + ' Another sentence with six words here.', 80)['textSha256'] == result['textSha256']:
        failures.append('the digest does not move with the text')
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('artifact', nargs='?')
    parser.add_argument('--label')
    parser.add_argument('--count', type=int, default=80)
    parser.add_argument('--out')
    parser.add_argument('--selftest', action='store_true')
    args = parser.parse_args()
    if args.selftest:
        return selftest()
    if not (args.artifact and args.label and args.out) or args.count < 40:
        parser.error('an artifact, --label and --out are required, and --count is at least 40')
    result = {'format': FORMAT, 'label': args.label, **draw(artifact_text(pathlib.Path(args.artifact)), args.count)}
    pathlib.Path(args.out).write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({k: result[k] for k in ('label', 'textSha256', 'sentences', 'step', 'offset')} | {'drawn': len(result['sample'])}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
