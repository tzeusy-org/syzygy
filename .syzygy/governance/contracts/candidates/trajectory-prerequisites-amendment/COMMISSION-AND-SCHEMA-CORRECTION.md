# Commission and work schema migration correction

[Observed] The predecessor for this correction is protected commit
`5c361c8b091f4c5ffed7d5c35d34c18916015a7e`, which contains PR #1139
and A-394 through A-398. Its independent review recorded **REVISE** before
the queue completed. The [specification impact correction](SPEC-IMPACT-CORRECTION.md)
records the resulting lag and its follow-up items.

## Commission and the approved Proposal

[Observed] RFC8-7 already records `queued-for-commission` on the approved
Proposal in the work plane under A-394. An open transition note in the RFC
0008 README linked the same act to the earlier published spelling in RFC
0001 and the manifests module of RFC 0003.

[Inferred] In both copies of RFC 0001 and the RFC 0003 manifests module,
spell the act **commission**, its record **commission record**, its terminal
state `commissioned`, and its graph relation `commissions`. RFC1-28
expressly places `queued-for-commission` in the existing `approved`
lifecycle state. RFC1-29 still makes the written record constitutive and
pins the warranted intent revision. RFC3-19 still assigns an approved
Proposal to the work plane until that record exists. The distinct doctrine
verb for a worker materializing an outcome remains in force. Remove the
obsolete spelling note from both RFC 0008 READMEs.

[Observed] The two foundation modules contained 42 and 7 uses of the old
act spelling in each of the installed and mirrored copies at the predecessor.
The one obsolete transition sentence accounted for the remaining prose
occurrence in the changed RFC 0008 files. The historical
`identity-authority-materialization.md` pathname remains the published module
locator. A-394 through A-398 remain history and retain their exact wording.

## Migration to a delegated work schema

[Observed] Both RFC 0008 §7 bullets delegate the physical schemas for plan
items, queue records, commission records and compaction records to the
Trajectory OpenSpec. They cited the version-stamp rule RFC3-22. RFC3-24
required an accepted contract to define every migration target. An adopted
specification could therefore define the initial physical schemas without
supplying a valid target for a later migration.

[Inferred] RFC3-24 recognizes exactly the four physical schemas that RFC
0008 §7 delegates. A migration record for one of them must name the exact
adopted specification version defining its target. Other migration targets
still require an accepted contract. The two RFC 0008 §7 bullets name
RFC3-19 and RFC3-22–25 as the applicable namespace, versioning and migration
rules. RFC3-23 still forbids an identity-changing migration. RFC3-25
still requires Unknown and read-only behavior for a newer unsupported
stamp. These clauses leave future physical definitions and any implementation
to the adopted Trajectory specification and its authorized work.

## Historical CAP1 evidence and rollback

[Observed] A-331 bound the CAP1 root adjudication v1.0 specification,
coverage, prospective projection, and the four RFC collateral files at the
source reached by its exact version tag. The current CAP1 requirement and
coverage have no wording change from this correction.

[Inferred] Keep the immutable source snapshots and historical projection
digests under A-331. Require the reviewed RFC1 violation-case passage and
RFC3-4 passage once in their governing section in each current, authored
and protected copy. Keep the specification, coverage and projection
byte-exact through each of those views. The checker reports a missing or
misplaced passage as an invalid binding. The source snapshot stays verified
against the original whole-file digests. Reverting the source changes
restores the former whole-file pin and the exact stated contract predecessor.

[Observed] The effective CAP1 result remains 42 requirements and 57
scenarios with the same composed digest. The accepted contract index still
enumerates 39 modules and 368 clause identities. The active manifest,
budget and fixture anchors, and directive register are generated from the
changed source. The separately performed acceptance manifests stay byte-exact.
