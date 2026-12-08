#!/usr/bin/env python3
"""Writes baseline-usage-record-2026-12-08.json for the usage-captured baseline re-run (syzygy-x0j4.1, runs C and D).

Reads, per run, the retained result JSON (the `claude -p --output-format json` final object) and the runner's own timing
file, digests every retained site file, and takes page, figure and citation counts from the count_sites.py output given.
Every figure in the record is read from those files here; none is typed in.

Usage: python3 -I make_usage_record.py --baseline <baseline dir> --subject <clone at the commit> --counts <count json>
         --timing run-c=<file> --timing run-d=<file> --prompt run-c=<file> --prompt run-d=<file> --out <json>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

COMMIT = '76dfda3dbbe33933fa68700320ad889a3b97aa6a'
RUNS = ('run-c', 'run-d')


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def pairs(values: list[str]) -> dict[str, Path]:
    return {k: Path(v) for k, _, v in (s.partition('=') for s in values)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--baseline', required=True, type=Path)
    parser.add_argument('--subject', required=True, type=Path)
    parser.add_argument('--counts', required=True, type=Path)
    parser.add_argument('--timing', action='append', required=True)
    parser.add_argument('--prompt', action='append', required=True)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    timings, prompts = pairs(args.timing), pairs(args.prompt)
    git = lambda *a: subprocess.run(['git', *a], cwd=args.subject, capture_output=True, text=True, check=True).stdout.strip()
    head, tree = git('rev-parse', 'HEAD'), git('rev-parse', 'HEAD^{tree}')
    assert head == COMMIT, head
    counts = json.loads(args.counts.read_text())
    template = args.baseline / 'PROMPT-USAGE.txt'
    runs: dict[str, object] = {}
    for run in RUNS:
        result_path = args.baseline / run / 'result.json'
        result = json.loads(result_path.read_text())
        timing = json.loads(timings[run].read_text())
        usage = result['usage']
        site = args.baseline / run / 'site'
        prompt_text = prompts[run].read_text(encoding='utf-8')
        assert prompt_text.endswith(template.read_text(encoding='utf-8'))
        runs[run] = {
            'promptSha256': hashlib.sha256(prompt_text.encode()).hexdigest(),
            'promptPrefix': prompt_text[: len(prompt_text) - len(template.read_text(encoding='utf-8'))],
            'resultJson': {'file': f'{run}/result.json', 'sha256': sha(result_path)},
            'exit': timing['exit'],
            'isError': result['is_error'],
            'subtype': result['subtype'],
            'stopReason': result.get('stop_reason'),
            'modelsReported': sorted(result['modelUsage']),
            'turns': result['num_turns'],
            'permissionDenials': len(result['permission_denials']),
            'usage': {
                'inputTokens': usage['input_tokens'],
                'outputTokens': usage['output_tokens'],
                'cacheReadInputTokens': usage['cache_read_input_tokens'],
                'cacheCreationInputTokens': usage['cache_creation_input_tokens'],
                'source': '[Observed] the usage object of the result JSON, as the tool reported it',
            },
            'modelUsage': {m: {k: v for k, v in u.items() if k in ('inputTokens', 'outputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'costUSD')} for m, u in result['modelUsage'].items()},
            'costUsd': {'value': result['total_cost_usd'], 'label': '[Inferred] total_cost_usd, computed by the tool from its own price table; no invoice was read'},
            'wallClockSeconds': {'value': round(timing['end'] - timing['start'], 1), 'source': '[Observed] the runner\'s own clock, process start to exit'},
            'toolReportedDurationMs': result['duration_ms'],
            'counts': counts['sites'][run],
            'files': {p.relative_to(site).as_posix(): sha(p) for p in sorted(site.rglob('*')) if p.is_file()},
            'finalReply': result['result'],
        }
    record = {
        'record': 'polaris-explanation baseline, re-run with usage captured: one plain agent session with a visualization brief, twice',
        'bead': 'syzygy-x0j4.1',
        'date': '2026-12-08',
        'supplements': 'baseline-record.json (runs A and B, unchanged); this record adds runs C and D, whose usage and wall-clock were captured',
        'subject': {
            'repository': 'https://github.com/psf/requests',
            'commit': head,
            'tree': tree,
            'clone': 'git init plus git fetch --depth 1 of the commit, checked out, made read-only (chmod -R a-w) and copied to OUTDIR/clone of each run before it started; never run',
        },
        'prompt': {
            'template': {'file': 'PROMPT-USAGE.txt', 'sha256': sha(template)},
            'from': {'file': 'PROMPT.txt', 'sha256': sha(args.baseline / 'PROMPT.txt')},
            'change': 'the first sentence of PROMPT.txt (make a shallow clone, record the commit in OUTDIR/COMMIT.txt) is replaced by one saying the clone at the commit is provided at OUTDIR/clone; every other byte is PROMPT.txt\'s',
            'perRun': 'each run\'s prompt is promptPrefix (naming OUTDIR) followed by the template; runs A and B were also given OUTDIR prepended, in a form not retained',
        },
        'procedure': {
            'tool': 'claude (Claude Code) 2.1.339, print mode, one invocation per run, no follow-up turn, cwd = OUTDIR, environment cleared to HOME, PATH and TERM',
            'command': 'claude -p <prompt> --model claude-fable-5-2 --output-format json --tools Read,Glob,Grep,Write,Edit,Skill --allowedTools Read,Glob,Grep,Write,Edit,Skill --disallowedTools Bash,WebFetch,WebSearch --strict-mcp-config --permission-mode dontAsk --permission-prompts none --no-session-persistence',
            'runner': 'tools/run_one.sh',
            'concurrency': 'runs C and D ran at the same time, as two processes',
            'dryProbe': '[Observed] before the runs, the same command asked to run a shell command through Bash: the session reported no Bash tool, the target file was not created, and it named its tools as Read, Write, Edit, Glob, Grep and Skill; a second probe named th-design and dataviz as the design or visualization skills the Skill tool offered',
        },
        'deviationsFromRunsAB': [
            'tools: runs A and B had the launching harness\'s default tool set (Bash among them); runs C and D had only Read, Glob, Grep, Write, Edit and Skill, so no command could run and nothing could be fetched',
            'clone: runs A and B made their own shallow clone and wrote COMMIT.txt; runs C and D were given the clone at the same commit',
            'harness: runs A and B were subagents of a lead session; runs C and D are top-level print-mode sessions (user settings, the user CLAUDE.md and its output style loaded; no MCP server)',
            'model: runs A and B are recorded as claude-fable-5-2 [Inferred]; runs C and D asked for claude-fable-5-2 and modelsReported is what each result JSON names',
        ],
        'runs': runs,
        'countsHow': {
            'script': 'tools/count_baseline_sites.py: ../m1f/tools/count_sites.py loaded unchanged with its citation pattern widened to the <code class="cite"> and <code class="src"> forms runs C and D wrote (the unwidened counter reads 0 citations on both), run over all four baseline sites at once against the subject at the commit',
            'pattern': counts['citationPattern'],
            'withheld': '../m1f/real-2026-12-08/output/run-record.json, so citationsIntoWithheldFiles means the same as in the M1-F comparison',
            'output': {'sha256': sha(args.counts)},
            'runsAB': {k: counts['sites'][k] for k in ('run-a', 'run-b')},
            'runsABUnchanged': '[Observed] the widened counter gives runs A and B the same figures as the M1-F comparison (m1f-evidence-2026-12-08.json, comparison.measuredOnBoth), so it reads no new form on them',
            'noFileFound': '[Inferred] run D cites by bare basename; citationsWithNoFileFound counts the basenames that name more than one tracked file (utils.py, __init__.py, compat.py), which the counter does not guess between',
        },
        'secretCheck': {
            'pattern': r'(?i)sk-ant|api[_-]?key|bearer\s|password|BEGIN [A-Z ]*KEY|oauth|refresh_token|access_token|ghp_|xox[bp]-',
            'result': '[Observed] 0 matches in each of the two retained result JSONs before retention; their keys are run metadata, usage, cost, session id and the final reply. credential_expires_at is a timestamp, not a credential',
        },
        'offlineCheck': {
            'pattern': r'''(?i)(?:src|href)\s*=\s*["'](?:https?:)?//|@import\s+url\(|url\(\s*["']?https?:''',
            'result': '[Observed] 0 matches over every file of the run C and run D sites; the pages were not opened in a browser',
        },
        'whatThisShows': '[Observed] two more draws of the same baseline brief at the same commit, with the tool\'s own token counts and the runner\'s wall-clock, and the retained sites. [Inferred] cost in dollars, which the tool computes.',
        'whatThisDoesNotShow': [
            'that runs A and B cost the same: they ran with other tools, in another harness, and their usage stays Unknown',
            'what a reader understands from any site: no reader measured one',
            'whether a citation supports its statement: the counter checks only that the cited file is tracked and the lines exist',
            'that any site renders well: neither session viewed its pages, and nobody has opened them in a browser for this record',
            'a distribution: two draws show that draws differ, not by how much in general',
            'an invoiced cost: costUsd is the tool\'s estimate',
        ],
    }
    args.out.write_text(json.dumps(record, indent=1, ensure_ascii=False) + '\n')
    print(json.dumps({r: {k: runs[r][k] for k in ('turns', 'usage', 'costUsd', 'wallClockSeconds', 'modelsReported')} for r in RUNS}, indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
