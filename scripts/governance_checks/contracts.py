"""Contract dependency, install-route, and surface-routing checks: CG-13, CG-14, CG-17."""

from __future__ import annotations

import os
import re
import tempfile

from governance_checks.common import (
    ACCEPTANCE_RECORD,
    ACT_RECORD_PATH,
    RFCS_DIR,
    ROUTING_MATRIX,
    Cap,
    NoteCap,
    get_root,
    is_forward_ref,
    read,
    rfc_modules,
    temporary_root,
)
from governance_checks.registry import check


# --------------------------------------------------------------- CG-13

DEPENDS_RE = re.compile(r"^depends_on:\s*\[(.*?)\]\s*$", re.M)


def _module_deps(rel):
    m = DEPENDS_RE.search(read(rel))
    if not m:
        return None
    return set(x.strip() for x in m.group(1).split(",") if x.strip())


def cg13_dependency_graph(res, modules=None):
    """`depends_on` resolves, and a package README equals its modules' union."""
    modules = modules if modules is not None else rfc_modules()
    known = set()
    for rel in modules:
        m = re.search(r"(RFC-\d{4})", os.path.basename(rel)) or \
            re.search(r"(RFC-\d{4})", rel)
        if m:
            known.add(m.group(1))
    findings, examined = [], 0
    packages = {}
    for rel in modules:
        deps = _module_deps(rel)
        if deps is None:
            continue
        for d in sorted(deps):
            examined += 1
            if d not in known:
                findings.append(f"{rel} — depends_on `{d}`, which has no "
                                f"module in the package (dangling)")
        parent = os.path.dirname(rel)
        if os.path.basename(parent).startswith("RFC-"):
            packages.setdefault(parent, {})[os.path.basename(rel)] = deps
    for pkg, mods in sorted(packages.items()):
        if "README.md" not in mods:
            continue
        readme = mods["README.md"]
        union = set().union(*[v for k, v in mods.items()
                              if k != "README.md"]) if len(mods) > 1 else set()
        examined += 1
        if readme != union:
            findings.append(
                f"{pkg}/README.md — depends_on is not the union of its "
                f"modules': extra {sorted(readme - union) or '[]'}, "
                f"missing {sorted(union - readme) or '[]'}")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-13  dependency edges resolve; README = module union",
            examined, len(findings), "edge",
            note=None if examined else "no depends_on rows found",
            details=findings)


def _selftest_dangling():
    with tempfile.TemporaryDirectory() as d:
        pkg = os.path.join(d, RFCS_DIR)
        os.makedirs(pkg)
        rel = f"{RFCS_DIR}/RFC-0001-kernel.md"
        with open(os.path.join(d, rel), "w", encoding="utf-8") as fh:
            fh.write("---\ndepends_on: [RFC-0099]\n---\n")
        with temporary_root(d):
            c = Cap()
            cg13_dependency_graph(c, modules=[rel])
            return c.rows[0][0] == "FAIL"


def _cg13_fixtures():
    cases = []
    c = Cap()
    cg13_dependency_graph(c, modules=[])
    cases.append(("CG-13 empty corpus warns, never passes",
                  c.rows[0][0] == "WARN"))
    cases.append(("CG-13 dangling edge detected", _selftest_dangling()))
    return cases


@check(
    "CG-13",
    owner=(
        "mechanical — a declared `depends_on` edge resolves inside the "
        "package, and a README is the union of its modules"
    ),
    fixtures=(_cg13_fixtures,),
    order=13,
)
def _run_cg13(ctx):
    cg13_dependency_graph(ctx.res)


# --------------------------------------------------------------- CG-14

ACCEPTED_HOMES = (
    (".syzygy/governance/contracts/rfcs", "created only by a wave act",
     "ACCEPT FOUNDATIONAL WAVE"),
    (".syzygy/map/topology", "created only by owner act 3",
     "ACCEPT TOPOLOGY"),
)


def _recorded_act_labels():
    """Phrase labels recorded as PERFORMED in the owner-act record."""
    if not os.path.exists(os.path.join(get_root(), ACT_RECORD_PATH)):
        return set()
    body = read(ACT_RECORD_PATH)
    if not body:
        return set()
    labels = set()
    for m in re.finditer(
            r"^(ACCEPT FOUNDATIONAL WAVE [A-Z][0-9]?|ACCEPT TOPOLOGY|"
            r"ADOPT PROJECT OVERVIEW): ([0-9a-f]{64})\s*$", body, re.M):
        labels.add(m.group(1))
    for m in re.finditer(
            r"^(CONFIRM CRAFT AMENDMENT: [A-Za-z0-9-]+)@([0-9a-f]{64})\s*$",
            body, re.M):
        labels.add(m.group(1))
    return labels


def _home_act_recorded(rel, recorded):
    for home, _why, prefix in ACCEPTED_HOMES:
        if rel.rstrip("/") == home or rel.rstrip("/").endswith(home):
            return any(label.startswith(prefix) for label in recorded)
    return False


def _dir_exists(d, all_paths):
    d = d.strip("/")
    if not d:
        return True
    root = get_root()
    for base in (root, os.path.join(root, os.path.dirname(ACCEPTANCE_RECORD))):
        if os.path.isdir(os.path.normpath(os.path.join(base, d))):
            return True
    return any(p == d or p.startswith(d + "/") or ("/" + d + "/") in p
               for p in all_paths)


def _git_excluded_roots():
    """Excluded path prefixes parsed from `.gitignore`."""
    roots = set()
    for line in (read(".gitignore") or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("!"):
            continue
        if any(c in line for c in "*?[]"):
            continue
        prefix = line.strip("/")
        if prefix:
            roots.add(prefix)
    return roots


def cg14_install_routes(res, record=None, all_paths=()):
    """Every path the acceptance ceremony names is valid for its role."""
    body = record if record is not None else read(ACCEPTANCE_RECORD)
    if not body:
        res.add("WARN", "CG-14  acceptance install routes valid", 0, 0,
                "route", note=f"{ACCEPTANCE_RECORD} unreadable")
        return
    m = re.search(r"^##\s*2\..*$", body, re.M)
    scope = body[m.start():] if m else body
    nxt = re.search(r"^##\s*3\.", scope, re.M)
    if nxt:
        scope = scope[:nxt.start()]
    corrected = re.compile(r"\b(previously|never existed|exists in no clone|"
                           r"corrected|unexecutable|was wrong|no longer|"
                           r"git-excluded|not part of the ceremony|"
                           r"founder machine only|absent from every clone)\b",
                           re.I)
    excluded_roots = _git_excluded_roots()
    findings, examined = [], 0
    seen = set()
    lines = scope.splitlines()
    for line_no, line in enumerate(lines, 1):
        window = "\n".join(lines[max(0, line_no - 2):line_no + 1])
        if corrected.search(window):
            continue
        for pm in re.finditer(r"`([A-Za-z0-9_.\-/]*/)`", line):
            path = pm.group(1)
            if path in seen or path in ("./", "/"):
                continue
            seen.add(path)
            examined += 1
            _p = path.strip("/")
            if any(_p == r or _p.startswith(r + "/") for r in excluded_roots):
                findings.append(
                    f"`{path}` — named by the ceremony as a location, but it "
                    f"is git-excluded and therefore absent from every clone; "
                    f"the step is executable only where the directory "
                    f"already happens to exist")
                continue
            exists = _dir_exists(path.rstrip("/"), all_paths)
            if "/" in path.strip("/") and is_forward_ref(path):
                if exists and not _home_act_recorded(path, _recorded_act_labels()):
                    findings.append(
                        f"`{path}` — declared as created by an act, but it "
                        f"already exists with no recorded act; the act "
                        f"cannot be performed")
            elif not exists:
                findings.append(
                    f"`{path}` — named by the ceremony as an existing "
                    f"location, but it does not exist; the step cannot be "
                    f"executed as written")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-14  acceptance install routes valid", examined,
            len(findings), "path",
            note=None if examined else "no directory paths found in the "
                                       "acceptance record's ceremony section",
            details=findings)


def _cg14_fixtures():
    cases = []
    c = Cap()
    cg14_install_routes(c, record=(
        "## 2. Ceremony\ncopy from `no-such-dir/` to "
        "`.syzygy/governance/contracts/rfcs/`\n## 3. Next\n"), all_paths=())
    cases.append(("CG-14 nonexistent install source detected",
                  c.rows[0][0] == "FAIL" and len(c.rows[0][4]) == 1))

    c = Cap()
    cg14_install_routes(c, record=(
        "## 2. Ceremony\ncreates `.syzygy/map/topology/`\n## 3. Next\n"),
        all_paths=(".syzygy/map/topology/keep.md",))
    cases.append(("CG-14 act-created home that already exists detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg14_install_routes(c, record=(
        "## 2. Ceremony\nmirror the SHA to `_bootstrap/state/`\n## 3. Next\n"),
        all_paths=("_bootstrap/state/FOUNDER_DECISION_LOG.md",))
    cases.append(("CG-14 git-excluded ceremony location detected",
                  c.rows[0][0] == "FAIL"
                  and "_bootstrap" in (c.rows[0][4] or [""])[0]))

    c = Cap()
    cg14_install_routes(c, record=(
        "## 2. Ceremony\nthe git-excluded `_bootstrap/state/` is not part of "
        "the ceremony\n## 3. Next\n"), all_paths=())
    cases.append(("CG-14 disclaimed git-excluded mention exempted",
                  c.rows[0][0] != "FAIL"))

    c = Cap()
    cg14_install_routes(c, record=(
        "## 2. Ceremony\nmirror the projection to `.syzygy/cache/views/`\n"
        "## 3. Next\n"), all_paths=(".syzygy/cache/views/x.md",))
    cases.append(("CG-14 dotted git-excluded root (.syzygy/cache) detected",
                  c.rows[0][0] == "FAIL"
                  and "git-excluded" in (c.rows[0][4] or [""])[0]))
    return cases


@check(
    "CG-14",
    owner=(
        "mechanical — a ceremony step names a location that exists in "
        "a clone, or an act-created home that does not yet"
    ),
    fixtures=(_cg14_fixtures,),
    order=14,
)
def _run_cg14(ctx):
    cg14_install_routes(ctx.res, all_paths=ctx.existing)


# --------------------------------------------------------------- CG-17

NOT_A_SUBCLAUSE = re.compile(
    r"\bno lettered sub-clause|\bnot\s+(?:separate\s+)?sub-clauses?\b", re.I)
SUBCLAUSE_WINDOW = 1
MATRIX_SECTION = re.compile(r"^## RFC-(\d{4}) — ", re.M)


def _declared_subclauses(bodies, declared):
    """Lettered identities a module positively declares as sub-clauses."""
    lines = bodies.splitlines()
    out = set()
    for i, line in enumerate(lines):
        if "sub-clause" not in line.lower():
            continue
        lo = max(0, i - SUBCLAUSE_WINDOW)
        window = " ".join(
            " ".join(lines[lo:i + SUBCLAUSE_WINDOW + 1]).split())
        if NOT_A_SUBCLAUSE.search(window):
            continue
        for rng in re.finditer(r"(RFC\d+-\d+)\((\w)\)[-–]\((\w)\)", line):
            stem, lo_c, hi_c = rng.groups()
            if stem in declared:
                for o in range(ord(lo_c), ord(hi_c) + 1):
                    out.add(f"{stem}({chr(o)})")
        for single in re.finditer(r"(RFC\d+-\d+\(\w\))(?![-–]\()", line):
            if single.group(1).split("(")[0] in declared:
                out.add(single.group(1))
    return out


def cg17_routing_completeness(res, matrix=None, modules=None):
    """Every clause of every contract the matrix routes is routed once."""
    body = matrix if matrix is not None else read(ROUTING_MATRIX)
    if not body:
        res.add("WARN", "CG-17  surface clauses routed exactly once", 0, 0,
                "clause", note=f"{ROUTING_MATRIX} unreadable")
        return
    sections = {int(n) for n in MATRIX_SECTION.findall(body)}
    if not sections:
        res.add("FAIL", "CG-17  surface clauses routed exactly once", 0, 1,
                "clause", details=[f"{ROUTING_MATRIX} — no `## RFC-NNNN — ` "
                                   f"section parsed, so the population of "
                                   f"routed contracts is unknown"])
        return
    row = re.compile(r"\|\s*`?(RFC(?:%s)-\d+(?:\([a-z]\))?)`?\s*\|"
                     % "|".join(str(n) for n in sorted(sections)))
    routed = {}
    for line in body.splitlines():
        m = row.match(line)
        if m:
            routed[m.group(1)] = routed.get(m.group(1), 0) + 1
    declared, unsectioned = set(), set()
    mod_list = modules if modules is not None else rfc_modules()
    for rel in mod_list:
        m = re.search(r"RFC-(\d{4})", rel)
        if not m:
            continue
        n = int(m.group(1))
        if n not in sections:
            unsectioned.add(n)
            continue
        for c in re.finditer(r"^\*\*(RFC%d-\d+(?:\([a-z]\))?)" % n,
                             read(rel), re.M):
            declared.add(c.group(1))
    bodies = "\n".join(read(rel) for rel in mod_list)
    declared |= _declared_subclauses(bodies, declared)
    findings = []
    for c in sorted(declared - set(routed)):
        findings.append(f"{c} — declared in a contract, absent from the matrix")
    for c in sorted(set(routed) - declared):
        if c.split("(")[0] in declared and c in bodies:
            continue
        findings.append(f"{c} — routed by the matrix, but no contract "
                        f"declares it; the row inflates coverage")
    for c, n in sorted(routed.items()):
        if n > 1:
            findings.append(f"{c} — routed {n} times; each clause takes one route")
    examined = len(declared | set(routed))
    outside = (f"contracts with modules and no matrix section, outside this "
               f"population: {', '.join(f'RFC-{n:04d}' for n in sorted(unsectioned))}"
               if unsectioned else None)
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-17  surface clauses routed exactly once", examined,
            len(findings), "clause",
            note=(outside if examined else "no clause identities found"),
            details=findings)


def _cg17_fixtures():
    cases = []
    cases.append(("CG-17 limb denied as a sub-clause is not declared",
                  not _declared_subclauses(
                      "Lettered limbs cited inside a parent clause "
                      "(RFC9-10(c), RFC9-19(b))\nare parts of that clause, "
                      "not separate sub-clauses, and resolve the same way.",
                      {"RFC9-10", "RFC9-19"})))
    cases.append(("CG-17 declared sub-clause range still enters the population",
                  _declared_subclauses(
                      "clauses: RFC7-1..RFC7-9 (sub-clauses RFC7-2(a)-(c))",
                      {"RFC7-2"}) == {"RFC7-2(a)", "RFC7-2(b)", "RFC7-2(c)"}))
    cases.append(("CG-17 `No lettered sub-clauses` denial still honoured",
                  not _declared_subclauses(
                      "**No lettered sub-clauses.** Lettered limbs cited "
                      "inside a clause — RFC8-2(a)-(c) — resolve to it.",
                      {"RFC8-2"})))

    c = Cap()
    cg17_routing_completeness(
        c, matrix="## RFC-0006 — x\n| `RFC6-1` | OS |\n| `RFC6-1` | OS |",
        modules=[])
    cases.append(("CG-17 double-routed clause detected",
                  c.rows[0][0] == "FAIL"
                  and any("routed 2 times" in d for d in c.rows[0][4])))

    c = Cap()
    cg17_routing_completeness(c, matrix="## RFC-0006 — x\n| `RFC6-999` | OS |",
                              modules=[])
    cases.append(("CG-17 routed-but-undeclared clause detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg17_routing_completeness(
        c, matrix="## RFC-0012 — new\n| `RFC12-1` | OS |\n| `RFC12-1` | OS |",
        modules=[])
    cases.append(("CG-17 a twelfth contract's section joins the population",
                  c.rows[0][0] == "FAIL" and "RFC12-1" in c.rows[0][4][0]))

    c = Cap()
    cg17_routing_completeness(c, matrix="| `RFC6-1` | OS |", modules=[])
    cases.append(("CG-17 matrix with no contract section fails",
                  c.rows[0][0] == "FAIL"))

    c = NoteCap()
    cg17_routing_completeness(
        c, matrix="## RFC-0006 — x\n| `RFC6-1` | OS |",
        modules=[f"{RFCS_DIR}/RFC-0001-project-graph-identity-state-planes.md"])
    cases.append(("CG-17 contract with modules and no section is printed",
                  "RFC-0001" in c.notes[-1]))
    return cases


@check(
    "CG-17",
    owner=(
        "candidate: `SURFACE-CLAUSE-ROUTING-MATRIX.md` — every surface "
        "clause takes exactly one phase route. Mechanically it is a "
        "completeness check over that matrix's own enumeration"
    ),
    fixtures=(_cg17_fixtures,),
    order=17,
)
def _run_cg17(ctx):
    cg17_routing_completeness(ctx.res)
