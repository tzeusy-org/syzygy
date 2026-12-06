"""Rule-6 mutation pass for syzygy-3efd.53: apply each mutant alone, run the newcomer tests, record killed/survived, restore."""
import json, os, pathlib, re, subprocess, sys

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
    ("M09", "newcomer-depth.ts", "if (html.startsWith('<!--', lt)) {", "if (html.startsWith('<!--x', lt)) {"),
    ("M10", "newcomer-depth.ts", "read.tags.some((tag) => tag.kind === 'open' && tag.wrapper !== null);", "read.tags.some((tag) => tag.kind === 'open' && tag.wrapper === null);"),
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
    ("M23", "status.ts", "depth: NEWCOMER_QUESTION_DEPTH[answer['questionId'] as string]!, answered: answer['kind'] === 'answered',", "depth: NEWCOMER_QUESTION_DEPTH[answer['questionId'] as string]!, answered: true,"),
    ("M24", "newcomer-probe.ts", "(by read: ${byRead}${unmarked})", "(${unmarked})"),
    ("M25", "newcomer-probe.ts", "  const depthMarked = pages.some((page) => marksDepth(outside.files.get(page)!));", "  const depthMarked = true;"),
    ("M26", "newcomer-depth.ts", "return classed ? { invalid: 'has no data-depth' } : null;", "return null;"),
    ("M27", "newcomer-depth.ts", "if (typeof tag.wrapper === 'object') return { ok: false,", "if (typeof tag.wrapper === 'string') return { ok: false,"),
    ("M28", "newcomer-depth.ts", "classValue.split(/[\\t\\n\\f\\r ]+/u).includes('depth');", "classValue.split(/[\\t\\n\\f\\r ]+/u).some((token) => token.startsWith('depth'));"),
    ("M29", "newcomer-depth.ts", "const attribute = html.slice(start, k).toLowerCase();", "const attribute = html.slice(start, k);"),
    ("M30", "newcomer-depth.ts", "const name = html.slice(lt + 1, k).toLowerCase();", "const name = html.slice(lt + 1, k);"),
    ("M31", "newcomer-depth.ts", "while (k < n && (SPACE.test(html[k]!) || html[k] === '/')) k += 1;", "while (k < n && SPACE.test(html[k]!)) k += 1;"),
    ("M32", "newcomer-depth.ts", "if (CLOSE_DIV.test(value)) return", "if (CLOSE_DIV.test('')) return"),
    ("M33", "newcomer-depth.ts", "'script', 'style', 'textarea', 'title', 'xmp',", "'script', 'style', 'xmp',"),
    ("M34", "newcomer-depth.ts", "if (CLOSE_DIV.test(content)) return", "if (CLOSE_DIV.test('')) return"),
    ("M35", "newcomer-depth.ts", "if (looksLikeWrapper(match[1]!) && !wrappers.has(match.index)) {", "if (looksLikeWrapper(match[1]!) && wrappers.has(match.index)) {"),
    ("M36", "newcomer-depth.ts", "some((token) => token.toLowerCase() === 'depth');", "some((token) => token === 'depth');"),
    ("M37", "newcomer-depth.ts", "if (!attributes.has(attribute)) attributes.set(attribute, value);", "attributes.set(attribute, value);"),
    ("M38", "newcomer-depth.ts", "const name = html.slice(lt + 2, j).toLowerCase();", "const name = html.slice(lt + 2, j);"),
    ("M39", "newcomer-depth.ts", "'noscript', 'plaintext', 'iframe', 'noembed', 'noframes']", "'noscript', 'iframe', 'noembed', 'noframes']"),
    ("M40", "newcomer-probe.ts", "const shown = depth === 3 ? undefined :", "const shown = depth >= 2 ? undefined :"),
    ("M41", "status.ts", "if (ids.length !== known.length || known.some((id) => ids.filter((seen) => seen === id).length !== 1)) {", "if (ids.length !== known.length) {"),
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
        try:
            run = subprocess.run(["npx", "vitest", "run", *TESTS], cwd=root, capture_output=True, text=True, env=env, timeout=600)
        except subprocess.TimeoutExpired:
            run = None
    finally:
        path.write_text(original, encoding="utf-8")
    text = "" if run is None else run.stdout + run.stderr
    tail = [line for line in text.splitlines() if re.search(r"^\s*Tests\s", line)]
    # A kill is a failed test in the summary (rule 6, R53-CODE note 7); a non-zero exit with no failed test, such as a transform or syntax
    # error, or a hang, is an invalid mutant, never a kill.
    failed = bool(tail) and re.search(r"\b[1-9][0-9]* failed\b", tail[-1]) is not None
    if run is None:
        outcome = "invalid"
    elif failed:
        outcome = "killed"
    elif run.returncode == 0:
        outcome = "survived"
    else:
        outcome = "invalid"
    results.append({"id": ident, "file": D + name, "old": old, "new": new, "outcome": outcome, "tests": tail[-1].strip() if tail else ""})
    print(ident, outcome, tail[-1].strip() if tail else "", flush=True)
record = {
    "subject": "syzygy-3efd.53 newcomer questions by reading depth (REQ-polaris-generation-035 version 2.98)",
    "commit": commit,
    "command": "npx vitest run " + " ".join(TESTS),
    "mutants": results,
    "killed": sum(r["outcome"] == "killed" for r in results),
    "invalid": sum(r["outcome"] == "invalid" for r in results),
    "rule": "killed only when the vitest summary reports a failed test; a non-zero exit without one, or a hang past 600 s, is invalid",
    "total": len(results),
}
out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
print(record["killed"], "of", record["total"], "killed")
