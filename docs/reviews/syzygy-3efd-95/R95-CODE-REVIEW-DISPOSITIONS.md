# Identity screening code review 1: dispositions

Review: `R95-CODE-REVIEW-RAW.md` in this directory, verdict `REVISE` (line 2), over `5045ee9ee`. It has 3 blocking findings and 6 notes. This is one round, and no confirmation review follows it (D10). The repairs are on `agent/syzygy-3efd.95`:

- the merge `9076113e1`, which brings in the .93 repairs;
- the code commit `867b3d79f`;
- the commit that lands this file.

The mutation records sit beside the runner in `docs/evidence/syzygy-3efd-95/`. Runs 1 and 2 are not edited.

## 1. Blocking: a non-handle string at an identity member is never screened

Repaired. `withheldIdentityFindings` has no handle gate.

- **What it screens.** Every string at an identity member is screened by the detectors, whatever its form. This includes a token followed by a space and a word, and a token past the 100-character bound. A match is a `schema` finding with the fixed detail, as for a handle. The schema finding the value also draws still stands.
- **Parts of a match.** A matched value that is not a handle is also withheld by each of its handle-shaped parts that a detector matches on its own.
  - The probe's own form showed why: the deep-dive page name `deep-dives/<token>_x.html` carries the token without the space, and the reading ledger writes that page name.
- **Tests.**
  - The view-level sweep now plants all three forms (a handle, a token and a word, an over-long token) at every identity member of all three drafts. That is 9 cases.
  - Each case asserts a finding at exactly each planted path.
  - Each case asserts that neither the planted value nor the bare token appears in the report, the render result, or any file of the run.
- **Mutant.** `handle-gate` restores the gate.

## 2. Blocking: `sessionId` is not screened

Repaired. `sessionId` is in `IDENTITY_MEMBERS`, so a token-shaped `sessionId` is a `schema` finding at `$.sessionId`, and the record and report carry `withheld-identity` in its place.

- **The review packet.** `review-packet.ts:251` builds a packet only for a revision whose check passed (line 52), so a draft with such a `sessionId` never reaches it.
- **Tests.**
  - The sweep plants `sessionId` too.
  - A unit case pins `$.sessionId`.
  - The derivation test matches `SESSION_ID_PATTERN` beside the handle pattern (note 7).
- **Mutant.** `member-session-dropped`.

## 3. Blocking: no adoption row

Repaired. Row A-349 records the behaviour change: secret-shaped identities fail check, and withheld identities and members are replaced in outputs.

- The review drafted a REQ-034 2.57 clause. It is quoted in the PR body, adjusted for notes 4 and 5, and the spec change follows as its own bead. There is no tag, because no spec version moves here.

## 4. Note: `blockId` and `citationId` are screened against denied-path words

Repaired. They are now screened by the detectors only (`clear(x, false)`), as an identity is.

- A finding's location keeps denied-path words for its member names. An unknown member name is free text the draft wrote, not an identity, and `finding-names.ts` now says so.
- **Unit case.** `blockId` and `citationId` `id_rsa` are kept, and an `at` member named `id_rsa` becomes `withheld-member`.
- **Mutants.** `block-id-denied-words` and `citation-id-denied-words`.

## 5. Note: the scrub rewrites short identities inside Syzygy's own strings

Repaired. The rule now depends on why a value was withheld.

- **Undecided values** (screening threw or answered `unavailable`) are replaced only where a string or member name equals them whole. `sectionId`, `is a handle` and a digest are never rewritten for an undecided `id` or `a`.
- **Detector-matched values** are replaced whole and also between word boundaries, where a word is a run of letters and digits. This covers a sentence, a composed name (`c-<id>`) and a page name (`<id>_x.html`). A word that only contains the value is left as written, so a hex digest is never rewritten inside and stays the bytes it hashes.
- **Unit cases.** Both rules are pinned.
- **Mutants.** `undecided-within`, `start-boundary-off` and `end-boundary-off`.

## 6. Note: the scrub is quadratic

Repaired. `withoutWithheldIdentities` reads each string once.

- At each word-run boundary it looks the run up in a map. The map is keyed by each matched value's longest word run, so values that share a prefix such as `ghp_` do not share a key.
- **Scale test.** 30,000 identities over 180,000 strings finishes within a 5-second bound and leaves no token. The quadratic form took about 25 s at 20,000 identities (the review's measure).

## 7. Note: members derived from the issued schema only

Repaired. The derivation test now walks every object, at any depth, of:

- the published `draftSchemaDocument`, which includes the walk, base views, base ends, levels and excerpt marks;
- every local schema form that `localDraftSchema` builds (each combination of its options);
- the side schemas (`HIGHLIGHTS_SCHEMA`, `NOTES_SCHEMA`, `BASE_SCHEMA`, `BASE_END_SCHEMA`).

It matches the handle pattern and `SESSION_ID_PATTERN`. The derived set equals `IDENTITY_MEMBERS` less `scope`, which is the one member listed by hand: a level's scope names a view or element but has no pattern.

## 8. Note: branches no mutant or test pins

Repaired. The runner now holds 35 mutants and 1 equivalent. Each line the note lists has a mutant:

- `handle-gate` (the former line 39);
- `cache-off` (the cache);
- `shortcut-off` (the empty-set identity);
- `longest-last` (the order of values sharing a key);
- `array-branch-kept`;
- `at-index-screened` (the index exemption);
- `at-shape-kept` (the `[]` shape);
- `fast-path-off` (the same finding object returned);
- `check-reads-stripped` (`submitted`, not the stripped document).

The `parseFault` guard is recorded as equivalent: a document that does not parse is `undefined`, and the screen reads no member of it. Run 3 (`identity-screen-mutation-run3-2026-11-29.json`, at `867b3d79f`) killed 35 of 35.

## 9. Note: the verdict schemas' `blockIds` and `spanIds`

Out of scope here. They belong to the review session and are read by review-check, not by draft check. The lead is filing the follow-on bead.
