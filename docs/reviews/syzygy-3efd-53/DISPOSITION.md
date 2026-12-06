# Disposition: newcomer depth specification review (syzygy-3efd.53)

[Observed] The review in `01-SPEC-REVIEW-RAW.md` is stored verbatim (CC-REV-6), and its file has SHA-256 `6104e5ab745c6afac8568a024110982f6533da59629317c9afbfedcc3f606204`. It is bound to two things:

- commit `306a438ac75112e57a9308ab3257fa4918a4a563`;
- the proposed requirement file, with SHA-256 `bbe61e988ba8c2ccf24a81692a443cf818df16921a1a0413de3eba399a71fff6`.

Its verdict word is `REVISE` (line 2). There was one review round and no confirmation round (D10). The repairs below change the requirement file. Its new digest is in `NDEPTH_SUBJECTS` of `scripts/check_spec_reconciliation.py`. These are later edits, noted here beside the review and not re-reviewed (rule 10, D13).

## Findings and repairs

1. **No index row (blocking).** [Observed] The row was added in `4e725fbe7`, after the reviewed commit: `dossier-newcomer-depth` in `openspec/README.md`, marked as a candidate with no adoption cell. At `4e725fbe7`, `check_spec_reconciliation.py --check` passes all 8 predicates, and `--selftest` passes with 1,005 of 1,005 mutants killed.
2. **An unknown or missing depth was unspecified (blocking).** The requirement now defines a depth wrapper: a `div` whose `class` holds the token `depth`, or that carries `data-depth`. A wrapper whose `data-depth` is absent or not 1, 2 or 3 leaves the packet unbuilt, with why, at `review-packet`, `review-check` and render alike. The first scenario, the Case and its falsifiers name it. `wrapperOf` and `depthView` in `packages/polaris-dossier/src/newcomer-depth.ts` refuse it. `newcomer-depth.test.ts` covers each form, at the view and at the packet:
   - no `data-depth`;
   - an empty value;
   - no value;
   - `4`;
   - `02`.
3. **The no-answers rule versus a new unbuilt reason.** The requirement now states the exception: where a depth wrapper leaves the packet unbuilt, the why in the region names that wrapper.
4. **Ambiguous refusal scope.** The rule is now limited to `div` tags. A depth wrapper of any depth that does not close is refused, the 30-second wrapper included, and so is a `div` end tag that closes no open `div`. No other element's tags are read. Tests cover each case: an unclosed depth-1 wrapper, an unclosed depth-1 wrapper around a closed deeper one, a stray `</div>`, and a stray `</span>` that is not read.
5. **Packet `/2` bytes not literal.** The requirement now spells out:
   - `depth` (1, 2 or 3) and `read` (`30 seconds`, `5 minutes`, `everything`) on each question;
   - `readingDepth` with `marked` and `copies`, two entries in the order depth 1 then depth 2, each holding `depth`, `read` and `files`;
   - each copy keyed by its packet page's path, holding `path`, `sha256` and `content`, in the packet's page order;
   - the literal shapes of the region's by-read figures and of each item's `(read for …)`.
6. **The "keep" citation.** `design.md` D1 now cites `docs/evidence/syzygy-jcgd-10/dispositions-2026-12-03.json:187-193`.
7. **The per-question read clause.** The clause now opens "where newcomer answers count" in its own right.
8. **Packet size.** The requirement and `design.md` D3 now say three things: the copies add at most twice the bytes of the pages they copy; the pages are those read under the site bound of version 2.18; and no further packet bound is set in this version.
9. **Section-granular check.** The requirement now says that the citation check fires only where a section sits inside a removed wrapper. A cited section the shorter read shows with some paragraphs removed still passes. `design.md` D4 says that the renderer of version 2.65 wraps no section, so on current renders the check guards a later renderer. `newcomer-depth.test.ts` puts a section (`deep-limits`) inside a 5-minute wrapper, and checks both the refusal of a 30-second citation of it and the admission of a 5-minute or everything citation.

## Not changed

- `REQUIREMENTS.diff` is regenerated over the requirement block. The reviewer noted that its hunk offsets differ by one line from a whole-file diff, and that is so: the offsets count from the requirement heading.
