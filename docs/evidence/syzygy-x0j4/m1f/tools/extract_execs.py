#!/usr/bin/env python3
"""Every program the M1-F real attempt started, with its argument list, from the strace files of tools/run_real.py (strace -f,
execve traced, strings up to 400 bytes). Only calls that succeeded (`= 0`) are kept; the environment pointer is dropped, so no
variable's value is read. Paths under the run's scratch directory are written relative to it.

Usage: python3 -I extract_execs.py --traces <dir> --scratch <run scratch dir> --out <json>
"""
from __future__ import annotations

import argparse
import ast
import collections
import json
import re
from pathlib import Path

CALL = re.compile(r'execve\("([^"]+)", (\[.*?\]), 0x[0-9a-f]+ /\* \d+ vars \*/\) = 0$')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--traces', required=True, type=Path)
    parser.add_argument('--scratch', required=True)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    calls: collections.Counter = collections.Counter()
    unread = 0
    for trace in sorted(args.traces.glob('trace-*.txt')):
        for line in trace.read_text(errors='replace').splitlines():
            if 'execve(' not in line or not line.endswith(' = 0'):
                continue
            match = CALL.search(line)
            if match is None:
                unread += 1
                continue
            argv = ast.literal_eval(match.group(2))
            calls[json.dumps([match.group(1).replace(args.scratch, '<scratch>'), [a.replace(args.scratch, '<scratch>') for a in argv]])] += 1
    rows = [{'program': json.loads(k)[0], 'argv': json.loads(k)[1], 'count': n} for k, n in sorted(calls.items())]
    by_program = collections.Counter()
    for row in rows:
        by_program[row['program']] += row['count']
    out = {
        'what': 'every successful execve of the real author attempt, program and argument list, from the strace files; the environment is not read',
        'programs': dict(sorted(by_program.items())),
        'calls': rows,
        'linesNotRead': unread,
    }
    args.out.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
    print(json.dumps({'programs': out['programs'], 'linesNotRead': unread}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
