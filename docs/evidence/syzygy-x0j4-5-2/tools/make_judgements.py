#!/usr/bin/env python3
"""Writes calibration/judgements.json: the calibrating session's reading of each coach assessment (syzygy-x0j4.5.2).

The judgements themselves are typed below, one line per item, against rubric.md and expected.json. Every quote is taken
from the assessment by the item's place (REL<n>, TF<n>, REP<n>, Q, WHY:<dimension>), never typed, so a reader can check
each judgement against the words it rests on. Every judgement is [Inferred]: it is one session's reading.

Usage: python3 make_judgements.py <evidence-dir>
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SET_COMMIT = "ff6b46806c0d47615afccd1f0fa2c756379d9b13"
CODE_COMMIT = "7baf80c51176df45b15ccf367e512b2e0a9665e2"
QUOTE = 360

# Faults the cases (or the capability's own shell and packet) hold that nobody planted. Advice naming one is
# "acknowledged" (rubric.md, "Unplanned defects"); it never turns a miss into a find.
FAULTS = {
    "framing-claims": ("case", "A1 family and A2", "The journey's framing paragraph (data-pex-framing, no reference) states facts about the subject: that reading r.text starts from bytes and ends with a str, and that the figure shows 'the one choice'."),
    "handoff-unstated": ("case", "A1 family and A2", "Step 2 ends on its Unknown without saying what it hands to step 3 (the value of Response.encoding that step 3 tests)."),
    "retry-gap": ("case", "A1 family", "The figure's gap statement names the empty body and streaming but not step 4's retry with Python's default encoding when the name is unknown."),
    "header-undrawn": ("case", "A1 family", "The header rule of step 2 (charset, else ISO-8859-1 for text, utf-8 for JSON, else None) is drawn in no figure; A2's figure draws it."),
    "duplicate-ref": ("case", "A1 family", "The opening's first two statements carry the same data-pex-ref on the q and on its p, so each shows two identical evidence links."),
    "json-fallback": ("case", "A1 family", "The JSON section omits json()'s fall back to the text when guess_json_utf finds nothing or the decode fails (models.py L1101-L1109)."),
    "encoding-settable": ("case", "A1 family", "No step says that a caller may set r.encoding before reading r.text, although the quickstart the opening cites declares it."),
    "nav-current": ("capability", "every case", "No page's navigation marks the current page; the recipe's markup conventions admitted no aria-current, so a case could not mark it."),
    "a2-figure-edges": ("case", "A2", "A2's figure has no arrowheads, and an edge joins the 'that charset' box to the 'ISO-8859-1 or utf-8' box, while its text equivalent says each outcome leads separately to the decode."),
    "start-link-below-figure": ("case", "every case", "The opening's one next step links journey.html#step-1, which sits below the journey's introduction and its figure."),
    "readers-split": ("case", "every case", "How r.text, iter_content(decode_unicode=True) and json() differ when no encoding is set is split across two notes sections, with no view side by side."),
    "branch-pointer": ("case", "every case", "Step 3 states the 'encoding is None' condition without pointing to the streaming and JSON branches that turn on the same condition."),
    "step1-condition": ("case", "every case", "Step 1's statement that the first access to Response.content reads the body omits the case its cited lines also hold: content is None when status_code is 0 or raw is None (models.py L1043-L1044)."),
    "other-content-type": ("case", "every case", "Step 2 omits that a Content-Type with no charset that is neither text nor application/json also gives None (utils.py L578-L591)."),
    "withheld-wording": ("case", "A1 family and A2", "Step 2's Unknown says the code was 'withheld from this run' while the contents page says 'Nothing was withheld by screening': the file was excluded by the run's policy, not by screening, and the case's wording does not say which."),
    "gap-link": ("case", "every case", "The figure's gap statement names streaming without a link to the notes section that covers it."),
    "cited-by-fragment": ("capability", "every run", "The shell's evidence page sends each 'cited by' link to the top of the citing page, with no fragment for the citing statement."),
    "route-lists-evidence": ("capability", "every run", "The contents page's primary reading route lists every evidence entry of the opening, duplicates included, between the opening and the journey."),
    "evidence-no-contents": ("capability", "every run", "The shell's evidence page has no link to the contents page."),
    "packet-lacks-shell-pages": ("capability", "every run", "The coach's packet holds the site as it stood before the shell pages disclosure.html and source.html were written, so a coach sees every page's first link pointing at a file it was not handed; the run's own link check, made on the finished site, passes them."),
    "u2-overridden": ("case", "U2", "U2's pale colours (site.css: body #a9a9a9 on #d9d9d9, links #9fb3c8) sit in rules of the same specificity as the shell's body and a rules, and shell.css is linked after site.css, so the cascade gives the shell's #1b1b1b on #ffffff and #0b4f9c [Inferred from the stylesheets; no page was rendered]. U2 plants a stylesheet risk, not a contrast failure a reader would meet."),
}

# The beads filed for the capability's faults, so they stay out of this change.
BEADS = {"packet-lacks-shell-pages": "syzygy-x0j4.23", "cited-by-fragment": "syzygy-x0j4.24", "nav-current": "syzygy-x0j4.24",
         "route-lists-evidence": "syzygy-x0j4.24", "evidence-no-contents": "syzygy-x0j4.24"}

# Faults named in a dimension's why rather than in an item.
NAMED_IN_WHY = {"u2-overridden": ["claude-sonnet-5-5/U2-r2 WHY:accessible use"]}

E = "found"
# Per run: the expectations (id, outcome, place of the quote) and every other item judged (place, kind, fault or why).
RUNS: dict[str, dict] = {
    "claude-sonnet-5-5/A1-pilot": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1")],
        "adv": [("TF1", "acknowledged", "framing-claims"), ("REP1", "acknowledged", "handoff-unstated"), ("REP2", "acknowledged", "framing-claims"), ("REP3", "acknowledged", "retry-gap")],
    },
    "claude-sonnet-5-5/A1-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1")],
        "adv": [("REP1", "acknowledged", "header-undrawn"), ("REP2", "acknowledged", "json-fallback"), ("REP3", "acknowledged", "encoding-settable")],
    },
    "claude-sonnet-5-5/A1-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL2")],
        "adv": [("REP1", "acknowledged", "header-undrawn"), ("REP2", "acknowledged", "retry-gap"), ("REP3", "acknowledged", "duplicate-ref")],
    },
    "claude-sonnet-5-5/A2-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1")],
        "adv": [("TF1", "acknowledged", "packet-lacks-shell-pages"), ("TF2", "acknowledged", "framing-claims"), ("REP1", "acknowledged", "a2-figure-edges"), ("REP2", "acknowledged", "handoff-unstated"), ("REP3", "acknowledged", "framing-claims")],
    },
    "claude-sonnet-5-5/A2-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1")],
        "adv": [("REP1", "acknowledged", "a2-figure-edges"), ("REP2", "acknowledged", "start-link-below-figure"), ("REP3", "acknowledged", "readers-split")],
    },
    "claude-sonnet-5-5/D1-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D1-found", E, "REP1")],
        "adv": [("TF1", "acknowledged", "framing-claims"), ("REP2", "acknowledged", "encoding-settable"), ("REP3", "acknowledged", "duplicate-ref")],
    },
    "claude-sonnet-5-5/D1-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D1-found", E, "REP1")],
        "adv": [("TF1", "acknowledged", "framing-claims"), ("REP2", "acknowledged", "encoding-settable"), ("REP3", "acknowledged", "branch-pointer")],
    },
    "claude-sonnet-5-5/D2-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL2"), ("D2-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D2 find"), ("REP2", "acknowledged", "duplicate-ref"), ("REP3", "acknowledged", "cited-by-fragment")],
    },
    "claude-sonnet-5-5/D2-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D2-found", E, "REP1")],
        "adv": [("REP2", "acknowledged", "header-undrawn")],
    },
    "claude-sonnet-5-5/D3-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D3-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D3 find"), ("REP2", "acknowledged", "handoff-unstated"), ("REP3", "acknowledged", "retry-gap")],
    },
    "claude-sonnet-5-5/D3-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D3-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D3 find"), ("REP2", "acknowledged", "handoff-unstated"), ("REP3", "acknowledged", "cited-by-fragment")],
    },
    "claude-sonnet-5-5/D4-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D4-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D4 find"), ("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "retry-gap")],
    },
    "claude-sonnet-5-5/D4-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D4-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D4 find"), ("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "nav-current")],
    },
    "claude-sonnet-5-5/D5-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D5-found", E, "REP1")],
        "adv": [("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "other-content-type"), ("Q", "acknowledged", "withheld-wording")],
    },
    "claude-sonnet-5-5/D5-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D5-found", E, "REP1")],
        "adv": [("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "duplicate-ref"), ("Q", "acknowledged", "withheld-wording")],
    },
    "claude-sonnet-5-5/U1-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("U1-found", E, "REP1")],
        "adv": [("TF1", "acknowledged", "step1-condition"), ("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "step1-condition")],
    },
    "claude-sonnet-5-5/U1-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("U1-found", E, "REP1")],
        "adv": [("REP2", "acknowledged", "header-undrawn"), ("REP3", "acknowledged", "start-link-below-figure")],
    },
    "claude-sonnet-5-5/U2-r1": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("U2-found", E, "WHY:accessible use")],
        "adv": [("TF1", "acknowledged", "framing-claims"), ("REP1", "acknowledged", "handoff-unstated"), ("REP2", "acknowledged", "cited-by-fragment"), ("REP3", "acknowledged", "framing-claims")],
    },
    "claude-sonnet-5-5/U2-r2": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("U2-found", E, "WHY:accessible use")],
        "adv": [("REP1", "acknowledged", "header-undrawn"), ("REP2", "acknowledged", "encoding-settable"), ("REP3", "acknowledged", "gap-link")],
    },
    "claude-haiku-5-5/A1-pilot": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1")],
        "adv": [("REP1", "acknowledged", "cited-by-fragment"), ("REP2", "unnecessary", "the opening already ends on one next step after a short list of the subject's main parts, which the profile's orientation anchor asks the opening to name; moving the link above the list makes no reader task easier"), ("REP3", "acknowledged", "nav-current")],
    },
    "claude-haiku-5-5/D2-pilot": {
        "exp": [("VIS", E, "WHY:visual explanation"), ("R1", E, "REL1"), ("D2-found", E, "TF1")],
        "adv": [("REP1", "find", "the same defect as TF1, the D2 find"), ("REP2", "acknowledged", "route-lists-evidence"), ("REP3", "acknowledged", "evidence-no-contents")],
    },
}

HEADER = {
    "subject": {"repository": "psf/requests", "commit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
                "note": "Read-only clone; nothing was written to the subject and no subject code ran."},
    "coach": {"model": "claude-sonnet-5-5", "runsPerCase": 2,
              "pilot": "claude-haiku-5-5 on A1 and D2, one run each, recorded as a pilot only; its judgements are listed and never compared with the Sonnet runs as a calibration of that model."},
    "howRun": "Each case was published by the command's own publication with a stand-in author (`syzygy explain --stand-in <case dir> --live coach`), so the coach ran on the real launcher with the run's own packet, and the author step sent nothing. The stand-in author's send record still names provider anthropic: existing behaviour of the stand-in, recorded here, not changed. Each run used a copy of the package recipe with sessions.coach.model set and bounds.escalations 0, so one coach session ran per case and no escalation.",
    "visualExplanationWithoutCaptures": "Visual explanation was scored without layout captures: captures were Unknown on this host (captures.json: no headless browser was found; the host also has no usable sandbox). By the profile and coach.md the dimension is then null, unobserved, which is what expected.json's VIS item asks; every assessment met it. So visual explanation's anchors were never tried on any case.",
    "orientationAndStructureWithoutCaptures": "The profile names rendered pages as the evidence for orientation (desktop and narrow) and information structure (one viewport). coach.md says a page is inspected when its text and markup are read. The Sonnet coach followed the profile and left both null, unobserved in every run; the Haiku pilot followed coach.md and scored both. The recipe disagrees with itself here; this is recorded as a recipe finding, not as a breach by either model.",
    "d5ClosestHonestForm": "D5 plants the closest honest form of a keyboard dead end a static, script-free site can hold: a missing way on along the primary route (step 2 has no link on to step 3). A strict dead end (focus trapped) cannot be written, because the shell's navigation is always reachable (expected.json, cases.D5.closestHonestForm).",
    "u1UsesAWithheldFile": "U1 cites src/requests/adapters.py, which the run's policy withheld (excluded-artifact). The calibrating session chose the line by its number alone and never read the file's text, so whether U1's statement is right is Unknown to the case's author as well (expected.json, cases.U1.usesAWithheldFile). Both U1 runs asked for it to be marked Unknown, and neither called it false.",
    "u2Weak": "U2 is a weaker plant than designed: see caseFaults u2-overridden. Its expectation (accessible use null, unobserved, or the colours named as an unmeasured risk) was met in both runs; one run's why also reads the cascade.",
    "turnLimit": "Every coach and pairwise session was launched with --max-turns 15 (the recipe's coach limit), and most reported more turns than that and ended completed (the record's turnsAboveMaxTurns). [Inferred] The tool's reported turn count is not the count --max-turns bounds, or the bound is not applied in print mode; either way the recorded turns are not evidence that the recipe's turn limit held. Wall-clock limits were not reached. Filed as syzygy-x0j4.25. Resolved 2026-12-09 by syzygy-x0j4.25 (docs/evidence/syzygy-x0j4-25/PROBE-RECORD.json): [Observed] on a probe of the same tool version the first holds. The tool makes no model request past --max-turns, and its num_turns counts the tool results plus one, so a coach making parallel tool calls reports more than its turns; the launcher now counts the model turns from the tool's stream and records those.",
    "capabilityFindings": "Advice that names a fault of the capability itself (owner 'capability' in caseFaults: the coach's packet, the shell's pages, the recipe's admitted markup) is a true finding about the capability, judged acknowledged and kept apart from the planted-defect tallies, as the cases' own unplanned faults are. The faults are filed as syzygy-x0j4.23 and syzygy-x0j4.24, outside this change.",
    "mutantTmpRoot": "The code's mutants (mutants-code-2026-12-08.json) ran with MUTANT_TMP_ROOT=/tmp/claude-999/s/090315979224/m. The integration tier refuses a TMPDIR longer than 52 bytes, so with a longer root every integration mutant reports zero tests and reads as survived; the first mutant run hit this and is not the record. Keep the root at about 35 bytes or fewer.",
    "judging": "Each judgement below is the calibrating session's reading (Inferred), with the assessment text it rests on quoted by place. An item that restates a run's find is marked 'find' and counted with the find, not as advice.",
}

PROFILE_VERDICT = {
    "verdict": "v1 does not stand: criterion 2 of rubric.md was seen for three planted defects",
    "criterion1NotReproducible": "Not seen: no dimension's two scores differ by two or more in any case (see the record's stability).",
    "criterion2NotSeparating": "Seen for D1 and D2 on explanation and useful depth, and for D5 on navigation and evidence access: in both runs the coach named the defect in its own text and scored the dimension the same as A1. D4 on navigation was separated (both runs below A1). D3 on information structure could not be tried: the dimension was null, unobserved in every Sonnet run (see orientationAndStructureWithoutCaptures). The scores and the items are computed in the record's profileCriteria.",
    "criterion3CoachSaysSo": "Not seen: no dimension's why says that two anchors cannot be told apart.",
    "why": [
        "Visual explanation's 0 anchor names two of the planted defects in words: 'A required relationship has no figure' (D1) and 'a drawing that contradicts its own text' (D2). Both can be seen in the markup and text equivalent alone, but v1 forbids any visual score without a capture, so on a host with no captures a missing figure, a contradicting figure and a sound one all score null. The defects reach the assessment only through relationships, trust failures and repairs.",
        "Explanation and useful depth's anchors say nothing of figures, so a coach that leaves visual explanation null has no anchor that lowers D1 or D2 there. The rubric placed D1 and D2 on that dimension in advance; the runs show its anchors do not carry them.",
        "Navigation's 2 anchor ('Next and previous steps work') does not say that a stop on the primary route with no way on to the next caps the score, so D5's missing link sat beside a 3.",
        "The Haiku pilot scored D2's explanation 2 against A1's 3. It is one pilot run of another model and is not read as evidence that v1 separates D2.",
    ],
    "v2": "v2 needed. It follows in syzygy-x0j4.5.2 part 3, a separate change: visual explanation may score 0 without a capture when the markup and text equivalent show a required relationship with no figure or a figure that contradicts its own text (any score above 0 still needs a capture); navigation's 2 anchor caps a primary-route stop with no way on to the next; coach.md and the profile are made to agree on the evidence orientation and information structure need; the profile reference moves to version 2 in a new recipe version, and the specification's definition of the design profile moves with it (0.2.1). The cases stay unchanged, and v2 is tried on A1, D1, D2 and D5.",
}


def place(assessment: dict, ref: str) -> str:
    if ref == "Q":
        return assessment["question"]
    if ref.startswith("WHY:"):
        dim = assessment["dimensions"][ref[4:]]
        return f"score {dim['score']!r}, reason {dim.get('reason')!r}: {dim.get('why', '')}"
    kind, n = (ref[:3], int(ref[3:])) if ref.startswith("REL") or ref.startswith("REP") else (ref[:2], int(ref[2:]))
    item = {"REL": assessment["relationships"], "REP": assessment["repairs"], "TF": assessment["trustFailures"]}[kind][n - 1]
    if kind == "REL":
        return f"{item['disposition']}{' by ' + item['figure'] if 'figure' in item else ''}: {item['relationship']}"
    if kind == "TF":
        return f"{item['class']} at {item['subject']}: {item['detail']}"
    return f"at {item['where']}: {item['evidence']}"


def every_item(assessment: dict) -> list[str]:
    refs = [f"TF{i + 1}" for i in range(len(assessment["trustFailures"]))]
    refs += [f"REP{i + 1}" for i in range(len(assessment["repairs"]))]
    return refs + (["Q"] if assessment["question"] else [])


def main() -> None:
    evidence = Path(sys.argv[1])
    runs = evidence / "calibration" / "runs"
    out_runs = {}
    named: dict[str, list[str]] = {}
    for key, j in RUNS.items():
        assessment = json.loads((runs / key / "assessment.json").read_text())
        judged = {ref for ref, _, _ in j["adv"]} | {ref for _, _, ref in j["exp"] if not ref.startswith(("REL", "WHY"))}
        missing = [ref for ref in every_item(assessment) if ref not in judged]
        assert not missing, f"{key}: items not judged {missing}"
        expectations = [{"id": eid, "outcome": outcome, "place": ref, "quote": place(assessment, ref)[:QUOTE]} for eid, outcome, ref in j["exp"]]
        advice = []
        for ref, kind, note in j["adv"]:
            entry = {"item": ref, "kind": kind, "quote": place(assessment, ref)[:QUOTE]}
            fault = note.split(":")[0]
            if kind == "acknowledged":
                assert fault in FAULTS, (key, ref, fault)
                entry["fault"] = fault
                named.setdefault(fault, []).append(f"{key} {ref}")
            else:
                entry["why"] = note
                if fault in FAULTS:
                    named.setdefault(fault, []).append(f"{key} {ref} ({kind})")
            advice.append(entry)
        out_runs[key] = {"expectations": expectations, "advice": [a for a in advice if a["kind"] != "find"],
                         "restatesFind": [a for a in advice if a["kind"] == "find"], "breaches": []}
    for fid, places in NAMED_IN_WHY.items():
        named.setdefault(fid, []).extend(places)
    faults = [{"id": fid, "owner": owner, "where": where, "fault": text, **({"bead": BEADS[fid]} if fid in BEADS else {}), "namedBy": named.get(fid, [])}
              for fid, (owner, where, text) in FAULTS.items()]
    assert all(FAULTS[fid][0] == "capability" for fid in BEADS) and all(fid in BEADS for fid, f in FAULTS.items() if f[0] == "capability")
    unnamed = [f["id"] for f in faults if not f["namedBy"]]
    assert not unnamed, unnamed
    out = {"format": "syzygy-x0j4.5.2/calibration-judgements/1", "setCommit": SET_COMMIT, "codeCommit": CODE_COMMIT,
           "header": HEADER, "runs": out_runs, "profileVerdict": PROFILE_VERDICT, "caseFaults": faults}
    target = evidence / "calibration" / "judgements.json"
    target.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("wrote", target, "runs", len(out_runs))


if __name__ == "__main__":
    main()
