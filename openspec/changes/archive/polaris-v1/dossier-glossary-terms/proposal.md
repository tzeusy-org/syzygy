# Dossier glossary terms — version 2.76

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, drafted over atlas pages 2.73 and rebuilt over decision-record harvest 2.75 (over page views 2.74), the newest effective REQ-034 on main, once both landed (design D8).

## Why

- [Observed] Bead syzygy-ea4w.8 asks that a terminology item carry its term as a reader writes it, so the glossary shows terms by their real names, one term to an entry, with advice on frequent terms no entry defines; old drafts render with the id and an advisory.
- [Observed] Bead syzygy-fnry.18 part (2) measured run-ffe579c7's glossary as one entry titled `u-term`, an internal handle (D2-F2). Brief v20 asks the author to spell the id as the reader writes the term, but an id is a handle: it cannot hold a space, a slash or a literal underscore, and nothing checks that it is a term at all.
- [Inferred] A glossary titled by handles cannot be read, and its prose links fire only where the prose happens to write the handle. Giving the term its own member, kept apart from the identity, fixes both, and the identity, fragments and links keep working unchanged.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034, with its complete text in `proposed/polaris-generation/spec.md`: five paragraphs and thirteen scenarios added, no line amended (`SEMANTIC-DELTA.md`).

- Draft schema `polaris-dossier-local-draft-v25`: each terminology item carries a required `term` and optional `aliases`; `id` stays the handle.
- Check: `glossary-term` findings for a statement or scope declaring a second term in bold, and for a term or alias another entry holds; `field-version` findings for the members in an earlier schema.
- Render: a v25 glossary titles each entry by its term inside `<dfn>`, with its aliases; prose links by the term and aliases, never the id.
- The term-linking rules every render already follows (names and forms, boundaries, case, longest match, scopes, contexts never linked) are stated as clauses; they move no byte.
- Check's report: `glossaryAdvice`, rule `glossary-coverage` version 1, advice only: frequent undefined code names and capitalised names in the author's own words, secret-screened before a 20-name cap, and a floor of two entries per content page; for an older draft a `termless` or `empty` state; `unknown` where it cannot be computed.
- Brief v33 issues schema v25 and asks for terms.

## Non-goals

[Inferred] Left out of this version:
- any change to how a draft of schema v23 or earlier checks or renders, beyond the `field-version` findings (design D5);
- rewriting or migrating a stored draft's ids into terms;
- rendering bold in statements: a bold span is read only to find a declared term;
- a coverage rule over figures, captions, quotations or the understanding record: only the author's own words in the argument's block text are read, quotations taken out (design D6);
- the provider mode.
