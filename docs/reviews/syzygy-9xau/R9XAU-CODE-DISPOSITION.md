# R9XAU-CODE disposition: live scorecard instrument version 2 (syzygy-9xau)

[Observed] The raw review is `R9XAU-CODE-REVIEW-RAW.md` in this directory, kept byte-identical (SHA-256
`e594c0bec00a2b7d0f3debe6c03b159588efe48b4ae6d79647df44443302ac45`). Its verdict is `REVISE` (line 2), over commit `1e9714124` (line 3),
diff `a48b8a027..1e9714124` (line 4). It has one blocking finding and four notes (line 98). Findings 1 to 4 were repaired in commit
`ff4789a3b`; finding 5 needed no change, for the reason given. A review is one round and gates nothing, so no confirmation round follows.

| Finding | Repair |
|---|---|
| 1, blocking: reason (b) of `policy.comparability` rested on a session read boundary that 5.0.0's own `successor.predecessor.relation` disclaims ("this retracts nothing of D11 … Where those texts differ SEC-2 and SEC-5 as amended by D11 govern"), and called 4.0.0 one of the versions with the earlier text | Reason (b) now rests on what the site discloses: 6.0.0 lands with the delivered raw-read disclosure (A-431) in the run record, the appendix and every page's machine form; 5.0.0, 3.0.0 and 2.0.0 carry the earlier texts, 5.0.0 defers to D11 where they differ, and the runtime delivered the disclosure only from A-431. The decision (5.0.0 and 6.0.0 not pooled) is unchanged, as the review advised. |
| 2, note: "often carry" was an unlabelled claim, and "Nygard-named ADR" overstated which ADRs the move reaches | Reason (a) now reads "a Nygard ADR whose name carries decision or decisions" and labels the effect on the when and extending questions "(Inferred, not measured)", with "could move" for "would move". |
| 3, note: the script's `--score` usage still named `polaris-live-scorecard/1` | It names `/2` under the default version 2 and `/1` under version 1. |
| 4, note: the module doc named only version 1 as the questions file and did not mention 4.0.0 | The doc names both versions, each bound by its SHA-256, and says version 2 leaves out 1.0.0 and 4.0.0. |
| 5, note: two governed design files describe the gap this change closes | No edit. Both sentences are conditional on this instrument and stay true: `dossier-raw-read-disclosure-delivery/design.md:47` says runs bound to 5.0.0 or 6.0.0 "are listed as not scored until its version 2 instrument", and `dossier-decision-records/design.md:23` says the frozen file "changes only by writing its version 2 beside it, so a run bound to 5.0.0 is listed as not scored until then". The adoption row for this change names both as closed. The raw `R-D11-DELIVERY-1-RAW.md` is not edited (CC-REV-6). |

[Observed] The repair changed the version 2 bytes, so its SHA-256 is now
`6e9b118e419e5ef74e4a3c2b65e0fbb4bc111297baa5d75951d58def8727ca68`, which `live-scorecard-v2.test.ts` pins; the pinned phrases now include
"a Nygard ADR whose name carries decision or decisions", "Inferred, not measured" and "delivered raw-read disclosure". No grade exists
against either version 2 digest, so no series is broken. Version 1 (`c48232561be2…bf6b95`) is unchanged.

[Observed] Rule 6 was run again over the repaired subject at `99ba60553`: the same 16 mutants, 16 killed
(`docs/evidence/syzygy-9xau/mutants-review-repair-2026-12-07.json`; the first round, at `1e9714124`, is
`docs/evidence/syzygy-9xau/mutants-2026-12-07.json`).
