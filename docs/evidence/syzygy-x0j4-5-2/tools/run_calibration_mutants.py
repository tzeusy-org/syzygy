#!/usr/bin/env python3
"""Rule-6 mutants for the M2-B calibration's code (syzygy-x0j4.5.2, tasks 2.4 and 2.5): `--live <roles>`, a step's model in
the settings (`sessions.<role>.model`), and the calibration-only pairwise judgement. One mutant per falsifier, each observed
through the test file that states the property. The run itself is `run_mutants.py`'s (the same unmutated double run, one
fragment replaced and restored per mutant, zero tests counted as survived); only the mutant list and the record's title differ.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-5-2/tools/run_calibration_mutants.py --out <record.json>

The integration tier refuses a TMPDIR longer than 52 bytes (its socket paths), so set MUTANT_TMP_ROOT to a directory of at most
about 35 bytes: a longer one makes every integration run report zero tests, and every mutant read as survived.

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_mutants as runner  # noqa: E402

TLIVE = ("integration", "apps/syzygy/src/explain/live-steps.test.ts")
TPAIR = ("integration", "apps/syzygy/src/explain/calibration-pairwise.test.ts")
TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TSESSION = ("unit", "packages/polaris-explanation/src/session.test.ts")
COMMAND = "apps/syzygy/src/explain/command.ts"
STEP = "apps/syzygy/src/explain/coach-step.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
PAIR = "apps/syzygy/src/explain/calibration-pairwise.ts"
MAIN = "apps/syzygy/src/main.ts"

MUTANTS = [
    # --live: a named step not live; the escalation following the coach's launcher rather than its own; --live without a stand-in,
    # or naming a step twice, accepted; the live steps not recorded.
    ("L1-live-ignored", "--live", "a step --live names launched on the stand-in all the same", COMMAND,
     "deps.launcher?.(inputs.live.includes(role) ? null : inputs.standIn);", "deps.launcher?.(inputs.standIn);", TLIVE),
    ("L2-escalation-follows-coach", "--live", "the escalation launched on the coach's launcher, whatever --live names", COMMAND,
     "launcherFor('coach'), launcherFor('escalation'), run,", "launcherFor('coach'), launcherFor('coach'), run,", TLIVE),
    ("L3-escalation-launcher-dropped", "--live", "the coach step ignoring the escalation's own launcher", STEP,
     "runAttempt(input.run, input.escalationLauncher ?? input.launcher, {", "runAttempt(input.run, input.launcher, {", TLIVE),
    ("L4-live-without-stand-in", "--live", "--live accepted without --stand-in", COMMAND,
     "  if (standIn === undefined) return { refused: '--live is given without --stand-in: with no stand-in every step is live already' };\n",
     "", TLIVE),
    ("L5-live-step-twice", "--live", "--live accepted naming a step twice", COMMAND,
     "if (roles.length !== names.length || new Set(roles).size !== roles.length) {", "if (roles.length !== names.length) {", TLIVE),
    ("L6-live-not-recorded", "--live", "the run record not naming the live steps", COMMAND,
     "      ...(inputs.live.length === 0 ? {} : { live: inputs.live }),\n", "", TLIVE),
    # sessions.<role>.model: not read; read unchecked, so a value the tool reads as an option passes; another key accepted beside
    # it; not asked for by the tool's options; not passed by the real launcher.
    ("M1-model-not-read", "settings model", "a step's model in the settings dropped", SESSION,
     "maxTurns: limit['maxTurns'], ...(model === undefined ? {} : { model }) });", "maxTurns: limit['maxTurns'] });", TSESSION),
    ("M2-model-unchecked", "settings model", "a model name the tool would read as an option accepted", SESSION,
     "if (model !== undefined && (typeof model !== 'string' || !MODEL_NAME.test(model))) {",
     "if (model !== undefined && typeof model !== 'string') {", TSESSION),
    ("M3-key-beside-model", "settings model", "a key other than the model accepted beside the limits", SESSION,
     "|| exactKeys(limit, ['wallClockSeconds', 'maxTurns', 'model']))", "|| true)", TSESSION),
    ("M4-model-option-dropped", "settings model", "the installed tool not asked for the model", RUNNER,
     "    ...(model === undefined ? [] : ['--model', model]),\n", "", TRUNNER),
    ("M5-model-not-passed", "settings model", "the real launcher not passing the step's model to the tool's options", RUNNER,
     "tool.options(request.limits.maxTurns, request.limits.model);", "tool.options(request.limits.maxTurns);", TRUNNER),
    # The pairwise judgement: reachable from the command's loop (imported by the command, given as its session step, or loaded by
    # the dispatcher); one order only; a label handed to the session; a judgement read with a task twice, or with a field beside
    # the tasks.
    ("P1-command-imports-pairwise", "pairwise calibration-only", "the command importing the pairwise judgement", COMMAND,
     "import { loadDeclaredPolicy } from './screening-policy.js';\n",
     "import { loadDeclaredPolicy } from './screening-policy.js';\nimport './calibration-pairwise.js';\n", TPAIR),
    ("P2-production-session-step", "pairwise calibration-only", "the command given a session step in place of the author step", COMMAND,
     "    now: () => new Date().toISOString(),\n", "    now: () => new Date().toISOString(),\n    sessions: async () => undefined,\n", TPAIR),
    ("P3-dispatcher-loads-pairwise", "pairwise calibration-only", "the dispatcher loading the pairwise entry", MAIN,
     "if (first === 'explain') await import('./explain/main.js');",
     "if (first === 'explain') await import('./explain/main.js');\nelse if (first === 'calibrate') await import('./explain/calibration-pairwise-main.js');", TPAIR),
    ("P4-one-order", "pairwise order-reversed", "the sites judged in one order only", PAIR,
     "= [[one, other], [other, one]];", "= [[one, other]];", TPAIR),
    ("P5-label-handed", "pairwise order-reversed", "a site handed to the session under its label", PAIR,
     "...await siteFiles(first.site, 'first'),", "...await siteFiles(first.site, first.label),", TPAIR),
    ("P6-task-twice-read", "pairwise judgement", "a judgement naming a task twice read", PAIR,
     "numbers.some((task, at) => task !== expected[at])", "false", TPAIR),
    ("P7-field-beside-tasks-read", "pairwise judgement", "a judgement with a field beside format and tasks read", PAIR,
     "if (keys.length !== 2 || keys[0] !== 'format' || keys[1] !== 'tasks') defects.push(",
     "if (false) defects.push(", TPAIR),
    # Review of #1219 (N1 to N3): a live repair accepted though no repair step exists; a dispatcher module loading a module by a
    # computed specifier the walk cannot follow (reviewer-m1a's X1); --live author accepted beside a stand-in whose author reads
    # the unscreened clone, and the refusal widened to every live author.
    ("N1-live-repair-accepted", "--live", "--live repair accepted though explain has no repair step", COMMAND,
     "  if (roles.includes('repair')) return { refused: '--live repair is refused: explain has no repair step yet, so it would start nothing' };\n",
     "", TLIVE),
    ("N2-computed-import", "pairwise calibration-only", "the dispatcher loading the pairwise entry by a computed specifier", MAIN,
     "if (first === 'explain') await import('./explain/main.js');",
     "if (first === 'explain') await import('./explain/main.js');\nelse if (first === 'calibrate') await import(['./explain/calibration', 'pairwise-main.js'].join('-'));",
     TPAIR),
    ("N3a-live-author-unscreened-accepted", "--live", "--live author accepted beside a stand-in whose author reads the unscreened clone",
     COMMAND, "  if (standIn.authorReadsUnscreenedClone && inputs.live.includes('author')) {", "  if (false) {", TLIVE),
    ("N3b-live-author-always-refused", "--live", "every --live author refused, whatever the stand-in says", COMMAND,
     "  if (standIn.authorReadsUnscreenedClone && inputs.live.includes('author')) {", "  if (inputs.live.includes('author')) {", TLIVE),
]


def main() -> int:
    runner.MUTANTS = MUTANTS
    args = sys.argv[1:]
    if len(args) != 2 or args[0] != "--out":
        print(__doc__, file=sys.stderr)
        return 2
    status = runner.main()
    out = Path(args[1])
    if out.exists():
        record = json.loads(out.read_text())
        record["title"] = "syzygy-x0j4.5.2 rule-6 mutants: the M2-B calibration's code (--live, sessions.<role>.model, the pairwise judgement)"
        record["tool"] = "docs/evidence/syzygy-x0j4-5-2/tools/run_calibration_mutants.py (the run is run_mutants.py's)"
        out.write_text(json.dumps(record, indent=2) + "\n")
    return status


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(runner.RUN_ROOT, ignore_errors=True)
    sys.exit(status)
