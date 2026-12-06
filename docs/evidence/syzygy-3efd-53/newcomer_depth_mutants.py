"""Rule-6 mutation pass for syzygy-3efd.53: apply each mutant alone, run the newcomer tests, record killed/survived, restore."""
import json, os, pathlib, subprocess, sys

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
only = set(sys.argv[3:])
D = "packages/polaris-dossier/src/"
TESTS = [D + "newcomer-depth.test.ts", D + "newcomer-probe.test.ts", D + "newcomer-probe-run.test.ts", D + "status.test.ts"]
M = [
    ("M01", "newcomer-depth.ts", "  'uncertainty': 1,", "  'uncertainty': 2,"),
    ("M02", "newcomer-depth.ts", "  'architectural-choice': 3,", "  'architectural-choice': 2,"),
    ("M03", "newcomer-depth.ts", "{ 1: '30 seconds', 2:", "{ 1: '30 second', 2:"),
    ("M04", "newcomer-depth.ts", "wrapper !== null && wrapper > depth) cut", "wrapper !== null && wrapper >= depth) cut"),
    ("M05", "newcomer-depth.ts", "if (cut !== null && open.length === cut.level) {", "if (cut !== null && open.length <= cut.level + 1) {"),
    ("M06", "newcomer-depth.ts", "if (open.length === 0) return { ok: false, reason: `a </div>", "if (open.length < 0) return { ok: false, reason: `a </div>"),
    ("M07", "newcomer-depth.ts", "const unclosed = open.find((entry) => entry.wrapper !== null);", "const unclosed = open.find((entry) => entry.wrapper !== null && entry.wrapper > depth);"),
    ("M08", "newcomer-depth.ts", "value === '1' || value === '2' || value === '3' ?", "value === '1' || value === '2' || value === '3' || value === '4' ?"),
    ("M09", "newcomer-depth.ts", "const TOKEN = /<!--[\\s\\S]*?-->|<(script", "const TOKEN = /<(script"),
    ("M10", "newcomer-depth.ts", "wrapperOf(match[2]) !== null) return true;", "wrapperOf(match[2]) === null) return true;"),
    ("M11", "newcomer-depth.ts", "answered: set.filter((answer) => answer.answered).length", "answered: set.length"),
    ("M12", "newcomer-depth.ts", ".join(', ');\n}", ".join('; ');\n}"),
    ("M13", "newcomer-probe.ts", "if (view.removed > 0) copied.set(page, view.content);", "if (view.removed >= 0) copied.set(page, view.content);"),
    ("M14", "newcomer-probe.ts", "if (view.removed > 0) copied.set(page, view.content);", "if (view.removed > 0) copied.set(page, outside.files.get(page)!);"),
    ("M15", "newcomer-probe.ts", "const depthMarked = pages.some(", "const depthMarked = pages.every("),
    ("M16", "newcomer-probe.ts", "const shown = depth === 3 ? undefined :", "const shown = depth === 1 ? undefined :"),
    ("M17", "newcomer-probe.ts", "if (shown !== undefined && !shown.has(citation['sectionId']))", "if (shown !== undefined && shown.has(citation['sectionId']))"),
    ("M18", "newcomer-probe.ts", "const unmarked = probe.depthMarked ? '' :", "const unmarked = !probe.depthMarked ? '' :"),
    ("M19", "newcomer-probe.ts", "? `Newcomer answer, ${answer.label} (read for ${answer.read}): ${shown(", "? `Newcomer answer, ${answer.label}: ${shown("),
    ("M20", "newcomer-probe.ts", "export const NEWCOMER_PACKET_FORMAT = 'polaris-dossier-newcomer-packet/2';", "export const NEWCOMER_PACKET_FORMAT = 'polaris-dossier-newcomer-packet/1';"),
    ("M21", "newcomer-probe.ts", " Answer each question from its own read alone.", ""),
    ("M22", "newcomer-probe.ts", "questionId: question.id, label: question.label, depth: question.depth,", "questionId: question.id, label: question.label, depth: 1 as const,"),
    ("M23", "status.ts", "[{ depth, answered: (answer as Record<string, unknown>)['kind'] === 'answered' }]", "[{ depth, answered: true }]"),
    ("M24", "newcomer-probe.ts", "(by read: ${byRead}${unmarked})", "(${unmarked})"),
    ("M25", "newcomer-probe.ts", "  const depthMarked = pages.some((page) => marksDepth(outside.files.get(page)!));", "  const depthMarked = true;"),
    ("M26", "newcomer-depth.ts", "return classed ? { invalid: 'has no data-depth' } : null;", "return null;"),
    ("M27", "newcomer-depth.ts", "if (wrapper !== null && typeof wrapper === 'object') return", "if (wrapper === undefined && typeof wrapper === 'object') return"),
    ("M28", "newcomer-depth.ts", ".split(/[\\t\\n\\f\\r ]+/u).includes('depth');", ".split(/[\\t\\n\\f\\r ]+/u).some((token) => token.startsWith('depth'));"),
    ("M29", "newcomer-depth.ts", "([^\\\\s\"'=<>\\`]+)))?(?=[\\\\s/]|$)`, 'u');", "([^\\\\s\"'=<>\\`]+)))?`, 'u');"),
    ("M30", "newcomer-depth.ts", "{ invalid: value === undefined ? 'has a data-depth with no value' :", "{ invalid: value !== undefined ? 'has a data-depth with no value' :"),

]
commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
results = []
env = dict(os.environ)
for ident, name, old, new in M:
    if only and ident not in only:
        continue
    path = root / D / name
    original = path.read_text(encoding="utf-8")
    assert original.count(old) == 1, (ident, original.count(old))
    path.write_text(original.replace(old, new), encoding="utf-8")
    try:
        run = subprocess.run(["npx", "vitest", "run", *TESTS], cwd=root, capture_output=True, text=True, env=env)
    finally:
        path.write_text(original, encoding="utf-8")
    tail = [line for line in (run.stdout + run.stderr).splitlines() if "Tests " in line]
    outcome = "killed" if run.returncode != 0 else "survived"
    results.append({"id": ident, "file": D + name, "old": old, "new": new, "outcome": outcome, "tests": tail[-1].strip() if tail else ""})
    print(ident, outcome, tail[-1].strip() if tail else "", flush=True)
record = {
    "subject": "syzygy-3efd.53 newcomer questions by reading depth (REQ-polaris-generation-035 version 2.98)",
    "commit": commit,
    "command": "npx vitest run " + " ".join(TESTS),
    "mutants": results,
    "killed": sum(r["outcome"] == "killed" for r in results),
    "total": len(results),
}
out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
print(record["killed"], "of", record["total"], "killed")
