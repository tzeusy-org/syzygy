"""Banner truthfulness and default-load budget checks: CG-4, CG-5, CG-8."""

from __future__ import annotations

import os
import re
import tempfile

from syzygy_gov.digest import sha256_file

from governance_checks.common import (
    AGENT_ADOPTIONS,
    CANDIDATES,
    CRAFT,
    PERFORMED_ACT_RECORD,
    TOPOLOGY_CANDIDATES,
    Cap,
    d10_supersession,
    get_root,
    read,
    temporary_root,
    verbatim_source,
)
from governance_checks.registry import REPORT_ONLY_NOTE, check


# --------------------------------------------------------------- CG-4

BANNER_LINES = 10
BANNER_EXEMPT = (f"{TOPOLOGY_CANDIDATES}/BUNDLE-MANIFEST.md",)
FRONT_DOOR = (
    f"{CANDIDATES}/README.md",
    f"{CANDIDATES}/00-README.md",
)
ACCEPTED_CLAIMS = (
    "accepted package", "accepted contract", "is accepted", "are accepted",
    "in force", "everything here binds", "have been performed",
    "has been performed", "no longer candidate", "binding package",
)
CLAIM_NEGATOR = re.compile(r"\b(no|not|never|nothing|none|until|neither|"
                           r"unaccepted|un-accepted)\b", re.I)
CLAIM_LOOKBEHIND = 80
SENTENCE_SPLIT = re.compile(r"""(?<=[.!?])[*_`)\]"']*\s+""")


def _accepted_claim(head, exempting=()):
    """(claim, context) for an unnegated, unattributed acceptance claim."""
    flat = " ".join(head.split())
    low = flat.lower()
    spans = []
    at = 0
    for part in SENTENCE_SPLIT.split(flat):
        start = flat.find(part, at)
        spans.append((start, start + len(part), part))
        at = start + len(part)
    for claim in ACCEPTED_CLAIMS:
        at = low.find(claim)
        while at >= 0:
            if not CLAIM_NEGATOR.search(low[max(0, at - CLAIM_LOOKBEHIND):at]):
                sentence = next((txt for lo, hi, txt in spans
                                 if lo <= at < hi), flat)
                if not any(tok in sentence for tok in exempting):
                    return claim, flat[max(0, at - 40):at + len(claim) + 20]
            at = low.find(claim, at + 1)
    return None


def _act_bound_names(paths):
    """Names a truthful acceptance claim inside the candidate tree may cite."""
    root = get_root()
    record = os.path.join(root, PERFORMED_ACT_RECORD)
    if not os.path.exists(record):
        return set()
    quoted = set(re.findall(r"\b[0-9a-f]{64}\b", read(PERFORMED_ACT_RECORD)))
    d10_bytes = (set((d10_supersession.installed_targets(root) or {}).items())
                 if d10_supersession.state(root) else set())
    names = set()
    for rel in paths:
        if not rel.startswith(f"{CANDIDATES}/"):
            continue
        full = os.path.join(root, rel)
        if not os.path.isfile(full):
            continue
        digest = sha256_file(full)
        if digest in quoted or (rel, digest) in d10_bytes:
            names.add(os.path.basename(rel))
            parent = os.path.basename(os.path.dirname(rel))
            if parent and parent != os.path.basename(CANDIDATES):
                names.add(parent)
    adoptions = os.path.join(root, AGENT_ADOPTIONS)
    if os.path.exists(adoptions):
        rows = "\n".join(line for line in read(AGENT_ADOPTIONS).split("\n")
                         if line.startswith("| A-"))
        for rel in paths:
            if rel.startswith(f"{CANDIDATES}/") and os.path.basename(rel) in rows:
                names.add(os.path.basename(rel))
    return names


def cg4b_no_accepted_claim(paths, res, corpus=None):
    """No file in a candidate home claims the acceptance has happened."""
    if corpus is None:
        corpus = [(p, read(p)) for p in paths
                  if p.endswith(".md")
                  and (p.startswith(f"{CANDIDATES}/")
                       or p.startswith(f"{TOPOLOGY_CANDIDATES}/"))
                  and not verbatim_source(p)
                  and "/round-2026-08" not in p]
    exempting = _act_bound_names(paths)
    findings = []
    for rel, body in corpus:
        head = "\n".join(body.splitlines()[:BANNER_LINES])
        hit = _accepted_claim(head, exempting)
        if hit:
            findings.append(
                f"{rel} — banner claims `{hit[0]}` with no negation and "
                f"nothing act-bound named in the same sentence: “{hit[1]}”. "
                f"Only the owner accepts (VIS-4), and the only act-bound "
                f"material in this tree is "
                f"{', '.join(sorted(exempting)) or '(none)'}; a banner "
                f"claiming more is the labelled-accepted prohibition, at the "
                f"file a reader meets first")
    res.add("FAIL" if findings else ("OK" if corpus else "WARN"),
            "CG-4b  candidate homes claim no acceptance", len(corpus),
            len(findings), "file",
            note=None if corpus else "no candidate-tree markdown — nothing "
                                     "examined",
            details=findings)


def cg4_candidate_banners(paths, res):
    targets = []
    path_set = set(paths)
    for rel in FRONT_DOOR:
        if rel in path_set:
            targets.append(rel)
    topology_note = f"{TOPOLOGY_CANDIDATES}/TRACKING-NOTE.md"
    topology_note_ok = (topology_note in path_set
                        and "candidate" in "\n".join(
                            read(topology_note).splitlines()[:BANNER_LINES]).lower())
    for rel in paths:
        if rel.startswith(f"{CANDIDATES}/policy-candidates/") and rel.endswith(".md"):
            targets.append(rel)
        elif (rel.startswith(f"{TOPOLOGY_CANDIDATES}/") and rel.endswith(".md")
              and rel not in BANNER_EXEMPT):
            if rel == topology_note or not topology_note_ok:
                targets.append(rel)
    if topology_note in path_set and topology_note not in targets:
        targets.append(topology_note)
    findings = []
    for rel in sorted(set(targets)):
        head = "\n".join(read(rel).splitlines()[:BANNER_LINES]).lower()
        if "candidate" not in head:
            findings.append(f"{rel} — no 'candidate' in the first "
                            f"{BANNER_LINES} lines")
    pkg_readme = f"{CANDIDATES}/README.md"
    covered = [p for p in paths
               if p.startswith(f"{CANDIDATES}/rfcs/") and p.endswith(".md")]
    marker_ok = pkg_readme in path_set and "candidate" in "\n".join(
        read(pkg_readme).splitlines()[:BANNER_LINES]).lower()
    if covered and not marker_ok:
        findings.append(
            f"{pkg_readme} — carries no candidate banner, and it is the "
            f"directory-level marker for the {len(covered)} module(s) under "
            f"`rfcs/`; without it those modules are unmarked")
    status = "FAIL" if findings else ("OK" if targets else "WARN")
    res.add(status, "CG-4a  candidate homes carry candidate banners",
            len(set(targets)), len(findings), "file",
            note=(f"plus {len(covered)} `rfcs/` module(s) covered by the "
                  f"directory-level marker `{pkg_readme}`" if covered
                  else "no candidate-home files found — nothing examined"),
            details=findings)
    cg4b_no_accepted_claim(paths, res)


def _cg4_fixtures():
    cases = []
    c = Cap()
    cg4b_no_accepted_claim([], c, corpus=[
        ("README.md", "# Accepted contract package — IN FORCE\n\n"
                      "> Everything under this directory is accepted and "
                      "binding. The owner acceptance acts have all been "
                      "performed.\n")])
    cases.append(("CG-4b accepted-claim banner detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg4b_no_accepted_claim([], c, corpus=[
        ("README.md", "# Candidate contract package — NOT ACCEPTED\n\n"
                      "> No owner acceptance act has been performed over any "
                      "of it. Nothing here is accepted.\n")])
    cases.append(("CG-4b negated candidate banner exempted",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg4b_no_accepted_claim([], c, corpus=[])
    cases.append(("CG-4b empty candidate tree warns, never passes",
                  c.rows[0][0] == "WARN"))

    bound = f"{CANDIDATES}/policy-candidates/SHAPE-TO-SPEC-IMPACT-POLICY-CANDIDATE.md"
    claim = ("> Two files under `%s` are **in force** by craft acts 6 and "
             "7.\n")
    c = Cap()
    cg4b_no_accepted_claim([bound], c, corpus=[
        ("README.md", "# Candidate contract package\n\n"
                      + claim % "policy-candidates/")])
    cases.append(("CG-4b acceptance claim naming an act-bound home exempted",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg4b_no_accepted_claim([bound], c, corpus=[
        ("README.md", "# Candidate contract package\n\n"
                      + claim % "history/")])
    cases.append(("CG-4b acceptance claim naming an unbound home detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg4b_no_accepted_claim([bound], c, corpus=[
        ("README.md", "# Candidate contract package\n\n"
                      "> **Accepted contract package — everything here is "
                      "in force.**\n"
                      "> Craft acts 6 and 7 put two policies **in force** "
                      "under `policy-candidates/`.\n")])
    cases.append(("CG-4b bold-closed sentence lends no attribution",
                  c.rows[0][0] == "FAIL"))
    return cases


@check(
    "CG-4",
    owner=(
        "VIS-4 (`doctrine/vision.md`) — \"Humans steer the vision; "
        "agents shape within it.\" A change is adopted by an owner "
        "decision or a recorded agent adoption (`AGENT-ADOPTIONS.md`), "
        "never by its own banner, so candidate material may not label "
        "itself accepted"
    ),
    fixtures=(_cg4_fixtures,),
    order=4,
)
def _run_cg4(ctx):
    cg4_candidate_banners(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-5

FALSE_BANNERS = (
    "this copy is the bootstrap-phase record",
    "this file is the bootstrap-phase record",
    "this directory is the bootstrap-phase record",
)
CANONICAL_MARK = "canonical home"
BANNER_POSITIVE_LINES = 3
CRAFT_POSITIVE_EXEMPT = (f"{CRAFT}/INSTALL-RECORD.md",)


def cg5_craft_banners(paths, res):
    craft_files = sorted(p for p in paths
                         if p.startswith(f"{CRAFT}/") and p.endswith(".md"))
    findings = []
    for rel in craft_files:
        low = read(rel).lower()
        for bad in FALSE_BANNERS:
            if bad in low:
                findings.append(f"{rel} — claims \"{bad}\" at the canonical home")
        if rel in CRAFT_POSITIVE_EXEMPT:
            continue
        head = "\n".join(read(rel).splitlines()[:BANNER_POSITIVE_LINES]).lower()
        if CANONICAL_MARK not in head:
            findings.append(f"{rel} — banner does not name this the "
                            f"{CANONICAL_MARK} in its first "
                            f"{BANNER_POSITIVE_LINES} lines")
    status = "FAIL" if findings else ("OK" if craft_files else "WARN")
    res.add(status, "CG-5   canonical craft banners truthful", len(craft_files),
            len(findings), "file",
            note=None if craft_files else "craft tree absent — nothing examined",
            details=findings)


def _cg5_fixtures():
    cases = []
    with tempfile.TemporaryDirectory(prefix="cg5-selftest-") as d:
        bad = f"{CRAFT}/bad-policy.md"
        ok = f"{CRAFT}/ok-policy.md"
        os.makedirs(os.path.join(d, CRAFT), exist_ok=True)
        with open(os.path.join(d, bad), "w", encoding="utf-8") as fh:
            fh.write("> This copy is the bootstrap-phase record.\n")
        with open(os.path.join(d, ok), "w", encoding="utf-8") as fh:
            fh.write("> Approved. This directory is the canonical home.\n")
        with temporary_root(d):
            c = Cap()
            cg5_craft_banners([bad], c)
            cases.append(("CG-5 false bootstrap banner in canonical craft detected",
                          c.rows[0][0] == "FAIL" and c.rows[0][3] == 2))
            c = Cap()
            cg5_craft_banners([ok], c)
            cases.append(("CG-5 truthful canonical craft banner passes",
                          c.rows[0][0] == "OK" and c.rows[0][3] == 0))
    return cases


@check(
    "CG-5",
    owner=(
        "VIS-1 (`doctrine/vision.md`) — \"Comprehensible truth first; "
        "never comprehensible fiction.\" A banner is a claim about the "
        "artifact it heads, and a false one is fiction a reader cannot "
        "see through"
    ),
    fixtures=(_cg5_fixtures,),
    order=5,
)
def _run_cg5(ctx):
    cg5_craft_banners(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-8

BUDGETS = (
    ("README.md", 1200, "root README review trigger"),
    ("AGENTS.md", 1500, "AGENTS review trigger"),
)
MODULE_TRIGGER = 4000
MODULE_DECOMPOSE = 5000
DEFAULT_LOAD = (
    "README.md",
    "AGENTS.md",
    ".claude/skills/heart-and-soul/SKILL.md",
    ".syzygy/intent/OVERVIEW.md",
)
TOKENS_PER_WORD = 1.35
TOOL_BLOCK_START = "<!-- BEGIN BEADS INTEGRATION"


def _authored_words(rel, text):
    """Words excluding any tool-managed block. Returns (authored, tool)."""
    idx = text.find(TOOL_BLOCK_START)
    if idx < 0:
        return len(text.split()), 0
    return len(text[:idx].split()), len(text[idx:].split())


def cg8_budgets(paths, res, measure=None):
    present = set(paths)
    read_text = measure if measure is not None else read
    lines, n = [], 0

    for rel in DEFAULT_LOAD:
        if rel not in present:
            lines.append(f"{rel} — absent; DEFAULT_LOAD names it as default "
                         f"load and it cannot be measured")
            n += 1
            continue
        n += 1
        authored, tool = _authored_words(rel, read_text(rel))
        total = authored + tool
        tok = round(total * TOKENS_PER_WORD)
        suffix = (f" ({authored} authored + {tool} tool-managed)" if tool
                  else "")
        lines.append(f"{rel} — {total} w ≈ {tok} est. tokens{suffix}")

    for rel, limit, label in BUDGETS:
        if rel not in present:
            continue
        authored, tool = _authored_words(rel, read_text(rel))
        if authored + tool > limit:
            lines.append(f"{rel} — {authored + tool} words, over the {limit}-word "
                         f"{label} (§11.4 trigger; review, not failure)")

    if "AGENTS.md" in present:
        authored, tool = _authored_words("AGENTS.md", read_text("AGENTS.md"))
        if not (900 <= authored <= 1200):
            lines.append(f"AGENTS.md — {authored} authored words, outside the "
                         f"900–1,200 target band (this checker's own "
                         f"figure, stated in no governing artifact; the "
                         f"nearest written one is the historical round "
                         f"charter §8.2's 'roughly 800–1,500 words')")

    modules = sorted(p for p in paths
                     if p.startswith(f"{CANDIDATES}/rfcs/") and p.endswith(".md"))
    for rel in modules:
        n += 1
        w = len(read_text(rel).split())
        if w > MODULE_DECOMPOSE:
            lines.append(f"{rel} — {w} words, above {MODULE_DECOMPOSE}: §11.4 "
                         f"focused decomposition review")
        elif w > MODULE_TRIGGER:
            lines.append(f"{rel} — {w} words, over the {MODULE_TRIGGER}-word "
                         f"active-module trigger (§11.4)")
    res.add("WARN" if n else "WARN",
            "CG-8   context budgets reported", n, len(lines), "artifact",
            note=("report-only — default-load figures (this checker's own "
                  "set) are printed every run; §11.4 triggers are "
                  "decomposition prompts, not failures"
                  if n else "nothing examined"),
            details=lines)


def _cg8_fixtures():
    cases = []
    c = Cap()
    cg8_budgets(("README.md", "AGENTS.md", ".syzygy/intent/OVERVIEW.md"), c,
                measure=lambda rel: "w " * 1000)
    cases.append(("CG-8 absent default-load artifact detected",
                  any("heart-and-soul" in d and "absent" in d
                      for d in c.rows[0][4])))

    c = Cap()
    cg8_budgets(DEFAULT_LOAD, c, measure=lambda rel: "w " * 1000)
    cases.append(("CG-8 in-band authored region raises no band finding",
                  not any("target band" in d for d in c.rows[0][4])))

    c = Cap()
    cg8_budgets(DEFAULT_LOAD, c, measure=lambda rel: "w " * 400)
    cases.append(("CG-8 under-band authored region detected",
                  any("400 authored words, outside" in d for d in c.rows[0][4])))

    c = Cap()
    cg8_budgets(DEFAULT_LOAD, c,
                measure=lambda rel: ("w " * 1000) + TOOL_BLOCK_START + (" t" * 800))
    cases.append(("CG-8 tool-managed block excluded from the authored figure",
                  any("1000 authored + 804 tool-managed" in d
                      for d in c.rows[0][4])
                  and not any("target band" in d for d in c.rows[0][4])))
    return cases


@check(
    "CG-8",
    owner=(
        "report-only; never fails. The decomposition triggers are "
        "`round-2026-08/OWNER-ROUND-CHARTER.md` §11.4, transcribed by "
        "the candidate CC-BUDGET-1 (owner item P-12). The default-load "
        "set, the AGENTS.md 900–1,200 authored-word band and "
        "TOKENS_PER_WORD are **this file's own operating figures**: no "
        "governing artifact states them. They were cited to charter "
        "§7.1/§7.3, which no tracked charter has (review RD-6 F-1)"
    ),
    fixtures=(_cg8_fixtures,),
    order=8,
    advisory_kind="report_only",
    advisory_reason=REPORT_ONLY_NOTE,
)
def _run_cg8(ctx):
    cg8_budgets(ctx.existing, ctx.res)
