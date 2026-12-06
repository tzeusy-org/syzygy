# Specification — polaris-project-wide-butlers-model

## Purpose

Polaris explains the full declared shape of the configured Butlers project in
plain language, with complete coverage, exact sources and visible gaps.

**Reading guide (non-normative).** This guide is a reading aid. It adds,
removes and changes no requirement; where it and a requirement differ, the
requirement governs.

- **What the specification covers.** Polaris shows the owner the whole
  Butlers project, not one capability.
  - A bounded observer reads Butlers' declared project-shape sources at one
    Git revision, and reads no body until three owner acts authorize it.
  - It accounts for every declared item and keeps every gap visible as
    Unknown, never as zero or as a missing row.
  - Polaris and the machine answer render one shared model, so both carry the
    same facts.
  - A cold-open walkthrough records what the owner could answer from Polaris
    alone; a separate owner judgment decides whether the comprehension
    criterion is met.
- **How a requirement reads.** Each requirement opens with its group and
  form, then states its required behavior.
  - Short requirements keep one paragraph; longer ones use bullets whose bold
    labels are reading aids, not defined terms.
  - **Verification** follows: the case, observable, oracle, oracle
    independence, falsifier and, where present, mutation proof.
  - Scenarios come next, and a `warrants` block closes each requirement with
    the authorities it rests on.
- **Order.** Requirements appear in file order, not numeric order:
  PWB-REQ-004 follows PWB-REQ-007, and the numbering has gaps (no 008, 009
  or 017–019).

```mermaid
flowchart LR
    A["Three owner acts:<br/>consent, policy, registry<br/>(PWB-REQ-005)"] --> R["Body reads: exact Git objects<br/>at one revision<br/>(PWB-REQ-001, 006)"]
    R --> C["Every source and declared item<br/>accounted for; conflicts kept<br/>(PWB-REQ-002, 003, 004)"]
    C --> M["One shared model;<br/>every claim carries its epistemic state<br/>(PWB-REQ-007)"]
    M --> P["Polaris: project first, then catalogs,<br/>item detail and exact sources<br/>(PWB-REQ-010 to 016)"]
    M --> J["Machine answer: the same facts<br/>(PWB-REQ-020)"]
    P --> W["Cold-open walkthrough readiness<br/>(PWB-REQ-021)"]
    W --> O["Separate owner judgment<br/>(PWB-REQ-022)"]
```

| Requirement | Group | Title |
|---|---|---|
| PWB-REQ-001 | Observation | Project-shape observation is revision-bound and explicitly scoped |
| PWB-REQ-002 | Coverage | Every declared project-shape item is accounted for |
| PWB-REQ-003 | Coverage | Missing, unreadable and excluded sources remain visible |
| PWB-REQ-005 | Admission | Consent and policy authority precede every body read |
| PWB-REQ-006 | Admission | Project-shape content stays contained, inert and bounded |
| PWB-REQ-007 | Truth | Every project claim carries its complete epistemic state |
| PWB-REQ-004 | Coverage | Conflicting declarations are disclosed and precedence is explicit |
| PWB-REQ-010 | Presentation | Polaris opens with the whole project |
| PWB-REQ-011 | Presentation | Project summary, catalogs and exact sources are progressively reachable |
| PWB-REQ-012 | Presentation | Owner-facing copy is direct and concise |
| PWB-REQ-013 | Presentation | Proposed work stays subordinate to current project truth |
| PWB-REQ-014 | Presentation | Every narrative claim is bounded, anchored and non-authoritative |
| PWB-REQ-015 | Presentation | Item detail preserves authority bands and exact intent |
| PWB-REQ-016 | Evaluation | Project comprehension works without vision or a pointing device |
| PWB-REQ-020 | Parity | Project-wide facts remain identical across human and machine views |
| PWB-REQ-021 | Evaluation | POC success includes whole-project cold-open comprehension |
| PWB-REQ-022 | Evaluation | Absent or unlawful owner judgment never becomes success |

Reader definitions:

- The **source-path population** is closed by four rules: the five pillar
  roots named in Butlers' root project-shape index; files named by each
  pillar's own index within that root; baseline `openspec/specs/*/spec.md`
  Git-tree entries; and top-level roster directories containing `butler.toml`,
  with their `MANIFESTO.md` when present.
  - Narrative links do not recurse.
  - Every source carries the name of the rule that admitted it, from this
    closed set: the first rule admits the root index itself as `root-index`,
    and the index file of each pillar root it names as `pillar-index`; the
    second rule admits each file a pillar's index names as
    `pillar-named-file`; the third admits each baseline spec as
    `baseline-spec-tree`; and the fourth admits each roster `butler.toml`, and
    its `MANIFESTO.md`, as `roster-tree`. A source that a loaded profile's tree
    population admits carries that population's `pathPattern` as its rule
    name.
  - A source that more than one rule admits carries one rule name, decided
    in this order: the root index is `root-index`, whatever else admits it;
    a pillar's index file is `pillar-index`, even when another pillar's
    index names it; a baseline spec, a roster `butler.toml`, or a source a
    loaded profile's tree population admits, is admitted by that tree
    population alone and carries its name, even when a pillar's index names
    it; and any other file a pillar's index names, a roster `MANIFESTO.md`
    included, is `pillar-named-file`. A source that two tree populations of
    one loaded profile admit carries the name of the first the profile
    declares.
  - Each rule declares whether it needs the root index read. The flag belongs
    to the rule; a loaded profile sets it for each tree population it
    declares. The first and second rules need the root index; the third and
    fourth, whose path patterns these definitions write, do not.
  - The root index is read when its body is read: present at the revision,
    admitted and read within its resource limits. A root index whose body is
    read but whose grammar fails is still read: a pillar root it does not name
    unambiguously leaves that pillar's index and named files unadmitted, a
    PWB-REQ-004 root grammar that fails is that requirement's failure, and
    neither qualifies a count of the third or fourth rule.
  - When the root index was not read, a rule that needs it mints no item.
    Where that rule is a tree population, each source its path pattern
    matches stays counted in the source-path population with an Unknown item
    denominator, giving the reason that the root index was not read. The
    first rule then admits only the root index itself, and the second admits
    no source.
  - When the root index was not read, a rule that does not need it still
    admits its sources, and every class and category item denominator, and
    every source-path population total, that counts one of them states that
    it was derived without a read root index.
- A **declared item** has one class from this closed set, read by that class's
  extraction rule (for a loaded profile, the class's grammar rows):
  `project-account-section` uses the six keys purpose, promises, refusals,
  architecture, V1 scope and V1 success; `principle` uses each numbered
  non-negotiable; `success-criterion` uses each list item in the two success
  sections; `catalog-entry` uses each top-level named entry under the V1 Core
  Infrastructure, Staffers, Butlers, Modules, Connectors, Dashboard, Identity
  System, Situational Awareness and Observability headings; `design-contract`
  uses each RFC index-table identity; `baseline-spec` uses each baseline spec
  directory; `topology-component` uses each first-column identity in the
  component tables; `craft-policy` uses each policy-file identity in the craft
  index; and `roster-identity` uses each top-level roster directory containing
  butler.toml.
  - No other prose, heading, link or file mints an item.
  - Each class belongs to one category: `project-account-section`,
    `principle`, `success-criterion` and `catalog-entry` to Heart and Soul;
    `design-contract` to Legends and Lore; `baseline-spec` to Spec and Spine;
    `topology-component` to Lay and Land; `craft-policy` to Craft and Care;
    and `roster-identity` to roster identity.
- Stable item identity is `(item class, declared key)`.
  - Repository-relative path and content hash are source-anchor state, never
    identity.
  - A duplicate key in one class is a contradiction rather than a path-based
    disambiguation.
- A **container shape** is how the items of one grammar row sit inside its
  source.
  - The vocabulary is closed at nine shapes, and no other shape is read.
  - Each shape's sentence says what the shape reads and how that reading
    fails.
  - Rules every shape shares are stated once here: a heading is an ATX heading
    written at column 0 outside fenced code, so an indented line is never a
    heading; a declared heading with a level matches only at that level, and
    one without a level at any level, always by exact text; a declared heading
    that is missing fails the source as missing-heading, and one that occurs
    more than once fails it as duplicate-key.
  - Wherever the shared rules above, or a shape or key form below, fail the
    source, the failure fails the class whose row it reads, in that source, as
    the exactness rules below state.
  - A list or table row that declares two or more headings at one level
    encloses that level: within the section of each heading one level higher
    that holds one of them (or the whole file, when the level is 1 or no
    such heading holds them), a heading at that level that no row of the
    source's grammar declares is an unenumerated heading.
    - An unenumerated heading mints no item and fails nothing: the row's
      declared headings keep their items.
    - It is surfaced, never skipped: the machine answer and Polaris give its
      text, its level and its exact source anchor, and route to that source.
    - The class's item denominator in that source renders Unknown with the
      reason unenumerated-heading and the count of such headings, because the
      items beneath them are not read.
  - When a list or table row declares more than one heading, the shape reads
    the section under each in the order declared, as it reads one section, and
    the items of all of them are that row's items.
  - A `heading-section` row declares at most two headings.
  - How list markers, table rows, fenced code and TOML lines are recognized is
    shared by every project and left to the observer:
    - `heading-section`: the body under the declared heading: the lines after
      it up to the next heading at the same or a higher level, with outer
      whitespace trimmed, NFC-normalized; the body may be empty; when a row
      declares two headings the item's text is the first heading's text, a
      blank line, its body, a blank line, the second heading's text, a blank
      line and its body, with outer whitespace trimmed.
    - `every-level-2-section`: every level-2 heading in the file, in file
      order; each part is the heading's text, a blank line and its body read
      as heading-section reads it, with outer whitespace trimmed, and the
      parts are joined by one blank line; a file with no level-2 heading fails
      the source as missing-heading.
    - `top-level-decimal-list`: each list item at column 0 in the section,
      which must be numbered: a decimal number followed by . or ) and a space
      or tab; a bulleted item at column 0 fails the source as malformed-list,
      and so does a section with no list item at column 0.
    - `top-level-list`: each list item at column 0 in the section, numbered or
      bulleted; a section with no list item at column 0 fails the source as
      malformed-list.
    - `top-level-bulleted-list`: each list item at column 0 in the section,
      which must be bulleted: a numbered item at column 0 fails the source as
      malformed-list; a section with no list item yields no items and does not
      fail.
    - `first-table-rows`: each body row of the first table in the section; a
      section with no table fails the source as malformed-row, and so does a
      body row of that table whose cell count differs from its header's; later
      tables in the section are not read.
    - `ordinal-section-table-rows`: each body row of every table in the
      section of every level-2 heading whose text opens with a decimal number,
      optionally one lowercase letter, and then the end of the text or a
      character that is not an ASCII letter, digit or underscore; a file with
      no such heading fails the source as missing-heading, and a body row
      whose cell count differs from its table's header fails it as
      malformed-row.
    - `tree-path`: the Git tree path itself, matched against the tree
      population's `pathPattern`; no body is read and nothing fails.
    - `toml-table-field`: the declared field of the declared TOML table:
      exactly one header line must name the table, and inside it the field
      must be written once as `field = "value"` or `field = 'value'` with a
      non-empty value; no such table, a repeated table, a repeated field or a
      missing or empty value fails the source as malformed-toml; a line in any
      other form, and the field inside any other table, is not read; an
      array-of-tables header such as `[[other]]` is a line in another form, so
      it neither opens a table nor ends the declared one; the value is trimmed
      and NFC-normalized, a backslash escape in a double-quoted value is not
      decoded, and the value becomes the item's context.
- An **item key form** says what becomes an item's key and how a key fails.
  - The forms are closed at eight, and no other key form is read:
    - `fixed`: the fixed key.
    - `leading-bold`: the item's leading bold span (`**` or `__`),
      NFC-normalized with whitespace runs collapsed; an item with no non-empty
      leading bold span fails the source as ambiguous-leading-label.
    - `leading-bold-or-code`: the item's leading bold span, or else its
      leading code span, NFC-normalized with whitespace runs collapsed; the
      span must be non-empty and followed, after optional whitespace, by a
      hyphen-minus, en dash or em dash, or the source fails as
      ambiguous-leading-label; each item's context is the text of the declared
      heading it was read under.
    - `prefixed-ordinal`: `<prefix>:<one-based ordinal>`, with the prefix the
      grammar row declares.
    - `first-cell-link-text`: the link text of the first cell, trimmed and
      NFC-normalized; the cell must be one whole link `[text](target)`,
      optionally with a space or tab and a title in double quotes after the
      target, with non-empty text, or the source fails as malformed-row.
    - `tree-key`: the `<key>` segment of the tree population's `pathPattern`.
    - `ordinal-and-label`: the heading's ordinal, a colon and the first cell's
      label; the first cell must be exactly one bold span with a non-empty
      label, or the source fails as malformed-row; each item's context is the
      heading's ordinal.
    - `link-target-basename`: the basename of the link target in the declared
      column, without its fragment; a table with no such column, or a cell in
      it that is not one whole link whose target has a non-empty last segment,
      fails the source as malformed-row.
  - A key that occurs twice within one class of one source fails the source as
    duplicate-key.
  - A grammar row states its key form by carrying that form's sentence above,
    word for word, or, for `prefixed-ordinal`, by
    `<prefix>:<one-based ordinal>` with its prefix written in; the form names
    are this text's labels for those sentences.
  - When a row declares more than one heading, a `prefixed-ordinal` key counts
    the row's items across its sections in the order declared and does not
    restart at each heading.
- The **project profile** declares a project's extraction grammar as grammar
  rows, and is carried in the project-shape observer's owner-adopted registry
  entry.
  - Each class above has one or more rows.
  - Each row names its class and its source; the heading or headings, each
    with its level when it has one and its exact text, or the tree population
    that locate it, when its shape reads one; every parameter its shape or key
    form reads, such as a table column, a TOML table and field or a key
    prefix; exactly one container shape; and exactly one item key form.
  - A tree population is declared by a path pattern, `pathPattern`, whose one
    `<key>` segment is a single directory name, and by `rootIndexRequired`,
    true or false; a tree population that does not declare it needs the root
    index.
  - A profile cannot add a class, a shape or a key form.
- Until a profile is declared for Butlers, the observer reads Butlers by the
  grammar written below, as a built-in default; no other project has a
  built-in default.
  - A Butlers profile that is declared but that the observer does not read,
    for any reason, is treated as one the loader refuses.
  - Only the loader determines whether a profile is declared; before a loader
    exists, the built-in default applies.
  - A Butlers profile the loader refuses never returns Butlers to the built-in
    default.
  - A project other than Butlers with no loaded profile has no extraction
    rules: its classes' and categories' item denominators are Unknown, never
    zero, and no item is minted for it.
  - Once a project's profile is loaded, it is the only source of that
    project's extraction rules.
  - A class that the loaded profile gives no row, or that has a row naming a
    shape or stating a key form outside these closed sets or lacking a
    parameter its shape or key form reads, or declaring more headings than its
    shape allows, is unreadable: its item denominator and its category's item
    denominator are Unknown, each source any of its rows names fails as a
    source in which a class fails, and every source stays in the source-path
    population.
  - The observer never substitutes a built-in rule for a loaded profile's
    missing or invalid one.
  - A loader that instead refuses the whole profile meets this rule only if
    every source stays in the source-path population with an Unknown item
    denominator and every class's and category's item denominator is Unknown.
- For every grammar, loaded or built-in, heading levels/text, top-level list
  depth, table column counts, one-based ordinals and literal keys are exact.
  - Unicode is NFC-normalized; no case folding, stemming or punctuation
    rewriting occurs.
  - Each class a source is assigned is read on its own. A missing heading,
    malformed row/list/TOML, unexpected duplicate key or ambiguous leading
    label in any of a class's rows fails that class in that source: the
    class's item denominator in that source is Unknown, with the failure as
    its reason, and the class yields none of its items from that source. A
    class that fails never produces a partial item set; an unenumerated
    heading is not a failure, and the items it leaves in place are complete
    for the headings the row declares.
  - A source in which a class fails keeps every other class it is assigned:
    each class that reads without failure keeps its items and its own item
    denominator. A source in which some classes fail and others read is
    partially extracted, and states for each class either its items and
    denominator or its failure and reason.
  - A source's own item denominator is Unknown whenever any class it is
    assigned has an Unknown item denominator in it, for any reason: a failed
    class, or a class with an unenumerated heading. A source whose every
    class reads but one carries an unenumerated heading is extracted, not
    partially extracted, and its own item denominator is still Unknown.
  - A class's item denominator across its sources, and its category's, is
    Unknown whenever the class is Unknown in any of those sources; the items
    of the sources where it read stay modeled and counted.
  - A source whose body is unavailable, unclassifiable or excluded, or whose
    read breaches a resource limit, has no class that reads: every class it is
    assigned has an Unknown item denominator in it.
- Butlers' profile declares exactly the following extraction grammar, which is
  literal:
  - `project-account-section` mints exactly six aggregate keys: purpose from
    vision.md H2 “What Butlers Is”; promises from vision.md H2 “What Success
    Looks Like”; refusals from vision.md H2 “What Butlers Is Not”;
    architecture from every H2 in architecture.md; V1 scope from v1.md H2
    “What v1 Ships” and “What v1 Defers”; V1 success from v1.md H2 “Success
    Criteria”.
  - `principle` is each top-level decimal-list item under vision.md H2
    “Non-Negotiable Rules”; its literal leading bold phrase is the key.
  - `success-criterion` is each top-level list item under vision.md H2 “What
    Success Looks Like” (`vision:<one-based ordinal>`) and v1.md H2 “Success
    Criteria” (`v1:<one-based ordinal>`).
  - `catalog-entry` is each top-level unordered-list item beneath the exact V1
    H3 headings Core Infrastructure, Staffers, Butlers, Modules, Connectors,
    Dashboard, Identity System, Situational Awareness and Observability; the
    leading bold or code span before the first dash is the literal key.
  - `design-contract` is each body row under the Index table in the Legends
    and Lore README; the first-column RFC link text is the key.
  - `baseline-spec` is each Git-tree path matching
    openspec/specs/<one-directory>/spec.md; the one directory is the key; its
    tree population does not need the root index.
  - `topology-component` is each first-column bold label in tables under an H2
    in lay-and-land/components.md whose text begins with a decimal plus
    optional lowercase suffix. The H2 establishes the literal ordinal context
    but mints no item itself; key is
    `<H2 ordinal>:<literal first-column label>`.
  - `craft-policy` is each body row in the Craft and Care README “Reading
    Order” table; the File-column link target basename is the key.
  - `roster-identity` is each Git-tree path
    roster/<one-directory>/butler.toml; the directory is the key and the TOML
    `[butler].name` must be non-empty; its tree population does not need the
    root index.
- The source-path denominator remains known through body-read failures.
  - An unavailable body's within-source item denominator is Unknown, never
    copied from a fixture or prior ambient state.

## ADDED Requirements

### Requirement: PWB-REQ-001 — Project-shape observation is revision-bound and explicitly scoped

Group: Observation. Form: **state projection/query**.

WHEN the POC observes Butlers, it SHALL bind the complete source-path
population to the configured repository's exact Git revision and SHALL bind
the consent record, secret-policy version, source-discovery version and
observer/parser version as deterministic evaluation inputs. Human and machine
readers SHALL receive those identities, the capture instant and the same source
population. Every emitted project-shape fact SHALL carry its source identity,
scope, capture instant and observer identity/version.

**Verification.**

- **Case**: observe a repository at a known revision whose five-pillar index
  and roster population are known independently, including a source-claimed
  instant distinct from the capture instant.
- **Observable**: the machine answer and Polaris expose the revision, source
  paths, source count, capture instant and every deterministic input and
  per-emission identity.
- **Oracle**: compare the exposed paths and revision to an independent Git tree
  listing and the closed discovery rules; exhaust every emitted fact's source,
  scope, capture-instant and observer-version stamp; verify capture time remains
  distinct from source-claimed time. Exact set, stamp and input-identity
  equality decides.
- **Oracle independence**: the expected set comes from Git and the Butlers
  indexes, not from the POC model.
- **Falsifier**: one source is absent, one arbitrary source is included, one
  deterministic input identity is missing, or exposed sources use different
  revisions.

#### Scenario: Source population is complete at one revision

- **WHEN** Butlers is observed at revision R
- **THEN** every admitted project-shape source resolves at R
- **AND** the human and machine views expose the same complete source set

```yaml
warrants:
  primary: VIS-7
  doctrine: [VIS-1, VIS-7, SEC-3]
  contracts: [RFC2-1, RFC4-1, RFC4-2, RFC4-3, RFC4-11, RFC6-15, RFC7-10]
  policies: [CC-SPEC-4, CC-TEST-3]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-020]
```

### Requirement: PWB-REQ-002 — Every declared project-shape item is accounted for

Group: Coverage. Form: **invariant**.

For every lawfully admitted source body, Polaris SHALL account for each
declared item discovered by the extraction grammar that governs its project
under the reader definitions (the grammar rows of its loaded project profile,
read only through the closed container shapes and item key forms, or, until
a profile is declared for Butlers, the Butlers grammar written there)
across Heart
and Soul, Legends and Lore, Spec and Spine, Lay and Land, Craft and Care and roster
identity. Each admitted item SHALL be in exactly one coverage state: modeled,
Unknown or contradicted. A source whose item population cannot be read SHALL
retain its source identity while its item denominator renders Unknown.
Each class of a source SHALL be accounted for on its own: a class that fails
in a source SHALL leave its own item denominator there Unknown without
withholding the items of any other class the source reads; a source with a
class whose item denominator is Unknown SHALL leave its own item denominator
Unknown; an unenumerated heading SHALL be surfaced, never skipped; and a
count derived without a read root index SHALL say so wherever it is shown.

**Verification.**

- **Case (sweep)**: enumerate the source population and every declared item in
  each readable category at one revision, then compare it to the model; include
  an unreadable source case, a loaded profile that gives one class no row, a
  loaded profile with a row that names a shape outside the vocabulary, a
  Butlers profile the loader refuses, and a project other than Butlers with no
  loaded profile; also a source assigned three classes in which one class
  fails and two read, a section enclosing the V1 catalog headings that holds
  a tenth level-3 heading, an observation whose root index was not read
  while baseline specs and roster directories exist in the tree, and a
  pillar index that names a baseline spec, a roster `butler.toml` and that
  roster directory's `MANIFESTO.md`.
- **Observable**: per-category identities and reconciling counts are visible in
  the machine answer and reachable from Polaris, together with each partially
  extracted source's per-class outcome, each unenumerated heading with its
  anchor and route, and each root-index qualification.
- **Oracle**: two independent extractors apply the literal grammar that
  governs the project to the revision-bound source population and must produce
  the same identities and D; for Butlers read through a loaded profile that
  reproduces the grammar written in these reader definitions, both also apply
  that written grammar and must produce the same identities and D, while for a
  class a loaded profile leaves unreadable the expected D is Unknown and the
  written grammar is not applied to it; modeled + Unknown + contradicted
  equals D, with each identity appearing once; malformed/unreadable sources,
  and every class a loaded profile leaves unreadable, carry an Unknown item
  denominator. The comparison is made per source and class: both extractors
  must name the same failed classes with the same reasons, and the same
  identities and D for every class that reads, so a failed class's D is
  Unknown while each sibling's D is known, and each source with a class whose
  D is Unknown has its own D Unknown; an independent scan of each enclosing
  section finds every unenumerated heading, the count per source and class
  equals the count the answer gives, and each one is surfaced; every source
  names the rule that an independent derivation of the source-path
  population admits it under, by the stated order for a source more than
  one rule admits; and with the root index unread, every source a
  rule that does not need it admitted carries the qualification, while no
  source of a rule that needs it mints an item.
- **Oracle independence**: the expected denominator is extracted from the
  source files, not from the POC's coverage object.
- **Falsifier**: the independent extractors disagree, a failed class emits a
  partial population, a failed class withholds the items of a sibling class
  that reads, a class or category item denominator that counts a failed class
  or an unenumerated heading is presented as known, a source with a class
  whose item denominator is Unknown presents its own item denominator as
  known, an unenumerated heading is skipped or mints an item or is
  miscounted, a source names no rule or a rule other than the one that
  admitted it, a source that more than one rule admits names a rule other
  than the one the stated order gives it, a count derived without a read
  root index is shown without that qualification, a rule that needs the
  root index mints an item when it was not read, a known source disappears,
  an admitted item appears twice or
  lacks a state, a known count does not reconcile, an unavailable body's
  item denominator is presented as known, an item is read through a shape or
  key form its governing grammar does not declare, a loaded profile's
  missing or invalid rule is replaced by a built-in one, a refused Butlers
  profile returns Butlers to the built-in grammar, a class a loaded profile
  leaves unreadable, or any class of a Butlers profile that is refused or
  declared but unread, reports a known item denominator, or a project other
  than Butlers with no loaded profile reports a known item denominator.

#### Scenario: Declared shape reconciles

- **WHEN** the configured Butlers revision declares D project-shape items
- **THEN** Polaris accounts for all D items exactly once
- **AND** every category reports modeled, Unknown and contradicted counts that
  sum to its denominator

#### Scenario: Butlers' profile reproduces the written grammar

- **WHEN** Butlers is observed through its loaded project profile
- **THEN** each item is extracted through the container shape and item key
  form its grammar row declares
- **AND** the identities and D equal those produced by the grammar written in
  these reader definitions

#### Scenario: Loaded profile gives one class no row

- **WHEN** Butlers' loaded profile has no grammar row for one class
- **THEN** that class's item denominator and its category's item denominator
  render Unknown
- **AND** every source stays in the source-path population and no built-in
  rule reads the class

#### Scenario: Loaded profile names a shape outside the vocabulary

- **WHEN** a grammar row in Butlers' loaded profile names a container shape or
  item key form outside the closed sets
- **THEN** that class's item denominator and its category's item denominator
  render Unknown, and each source any of the class's rows names fails as a
  source in which a class fails
- **AND** no built-in or nearest shape reads the class in its place

#### Scenario: Refused or unread Butlers profile does not fall back

- **WHEN** a profile is declared for Butlers and the loader refuses it or the
  observer does not read it
- **THEN** every Butlers class's item denominator and its category's item
  denominator render Unknown
- **AND** every source stays in the source-path population and the grammar
  written in these reader definitions reads no class

#### Scenario: Project with no profile has Unknown item denominators

- **WHEN** a project other than Butlers is observed with no loaded profile
- **THEN** each of its classes' item denominators and each category's item
  denominator render Unknown, never zero
- **AND** no item is minted for it and the grammar written in these reader
  definitions reads none of its classes

#### Scenario: A failing class keeps its siblings

- **WHEN** a source is assigned three classes and one of them fails its
  grammar while the other two read
- **THEN** the failed class's item denominator in that source, its class's
  and its category's item denominators render Unknown with the failure's
  reason
- **AND** the two classes that read keep their items modeled and their own
  item denominators known
- **AND** the source's own item denominator renders Unknown, and the source
  is shown as partially extracted with each class's outcome

#### Scenario: An unenumerated heading is surfaced, not skipped

- **WHEN** a section that holds the V1 catalog headings also holds a level-3
  heading outside the nine
- **THEN** that heading is surfaced with its text and exact source anchor,
  routes to its source and mints no item
- **AND** the items under the nine headings stay modeled while the
  catalog-entry and Heart and Soul item denominators, and the V1 index's own
  item denominator, render Unknown with the reason unenumerated-heading

#### Scenario: Counts derived without a read root index say so

- **WHEN** the root index was not read and the tree holds baseline specs and
  roster directories
- **THEN** the baseline-spec and roster sources are admitted, and every class
  and category count, and the source-path population total, that includes
  them states that it was derived without a read root index
- **AND** no source of a rule that needs the root index mints an item, nor
  does any source of a loaded profile's tree population that does not
  declare `rootIndexRequired`
- **AND** every admitted source names the rule that admitted it, the root
  index itself as `root-index`

#### Scenario: A source two rules admit carries one rule name

- **WHEN** a pillar's index names a baseline spec, a roster `butler.toml`
  and that roster directory's `MANIFESTO.md`
- **THEN** the baseline spec is named `baseline-spec-tree` and the
  `butler.toml` `roster-tree`, each with its tree population's class
- **AND** the `MANIFESTO.md` is named `pillar-named-file`
- **AND** the root index is named `root-index` and each pillar's index file
  `pillar-index`, whichever index also names them

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-1, VIS-2, VIS-7]
  contracts: [RFC1-14, RFC2-23, RFC6-16, RFC6-17, RFC7-15]
  policies: [CC-SPEC-4, CC-SPEC-11, CC-TEST-5, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-030]
```

### Requirement: PWB-REQ-003 — Missing, unreadable and excluded sources remain visible

Group: Coverage. Form: **prohibition**.

The POC SHALL NOT shrink the source-path denominator when a project-shape
source is missing, unreadable, unclassifiable or excluded by the secret policy.
The affected source SHALL render Unknown with a fixed reason; its item
denominator SHALL render Unknown unless an identified, lawfully admitted
observation supplies that exact population. Exclusion provenance SHALL contain
no excluded body content.

**Verification.**

- **Case (counterexample + sweep)**: remove one admitted source, deny one read,
  and supply one source that the content classifier excludes.
- **Observable**: each case remains in coverage as Unknown; the machine answer
  and Polaris expose the reason without sensitive content.
- **Oracle**: compare the Git source-path population to the post-fault source
  population and scan every model, cache, log, HTML, JSON and record sink for
  sentinels; equal source denominators, Unknown item denominator, expected
  reasons and zero sensitive sentinels decide.
- **Oracle independence**: injected filesystem faults and sentinel values are
  controlled outside the observer.
- **Falsifier**: a faulted source disappears, becomes modeled, loses its reason,
  or reproduces excluded content.

#### Scenario: Excluded source fails closed

- **WHEN** an admitted shape source cannot be classified as safe to index
- **THEN** its source identity remains counted as Unknown
- **AND** its within-source item denominator is Unknown
- **AND** only hash-not-body exclusion provenance is exposed

```yaml
warrants:
  primary: SEC-5
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-5]
  contracts: [RFC2-2, RFC2-23, RFC4-4, RFC5-16, RFC5-17, RFC6-27]
  policies: [CC-BAR-5, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-032]
```

### Requirement: PWB-REQ-005 — Consent and policy authority precede every body read

Group: Admission. Form: **prohibition**.

- **Read authority.** The POC SHALL NOT read any Butlers project-shape body
  until each of the exact per-repository observation-consent record, the
  observing Syzygy project's concrete secret-detection/classification policy
  and the project-shape observer's governance-plane adapter-registry entry
  carries an effective human owner act under RFC3-16(a), bound under
  RFC3-16(b) to the artifact's exact digest, identity, act type, project and
  scope.
  - Each act SHALL be accepted in state (1),
    `owner-adopted (bootstrap, uncorrelated)`, or state (2),
    `Syzygy-verified`.
  - The three states SHALL be evaluated independently, and an all-valid triple
    SHALL admit reads whether its states are equal or mixed.
  - Specification sign-off, tree attribution, a Git commit or tag, a machine
    submission or an agent assertion SHALL NOT substitute for any act.

- **Inputs and disclosure.** Each authority artifact identity and digest,
  act-record identity, act type and scope, provenance state, and A1
  audit-record identity or explicit absence SHALL be an evaluation input.
  - Every human and machine rendering of the authorization basis and every
    dependent body-derived result SHALL expose each authority's exact state.
  - Only state (2) MAY be called independently verified.
  - State (1) SHALL render exactly:
    `Owner-trusted only; same-tree forgeable from Syzygy's perspective. Digest detects drift, not authorship or attendance.`

- **State validity.** A state-(1) act SHALL be valid only when the human act
  explicitly selected state (1) and records the A1 audit-record identity as
  absent.
  - A record claiming state (2) whose correlation is failed, unavailable or
    indeterminate SHALL be invalid and SHALL NOT downgrade to state (1).

- **Invalid cases.** The closed invalid-case population SHALL contain exactly
  195 independently decided cases.
  - “Malformed” below means type- or shape-invalid; “wrong but present” means
    well-formed but semantically different from the controlled evaluation
    input.

| Case group | Required independent cases | Count |
|---|---|---:|
| RFC3-16(b) binding fields, per consent/policy/registry act | For each of project identity, stable artifact identity, exact digest, act type, act instant, scope, supersession/revocation target and A1 identity-or-explicit-absence: missing, malformed and wrong but present. Owner attribution has four independent cases: missing, malformed, another human and a non-human principal. Wrong instant includes a future instant; wrong A1 includes a mismatched but present identity. | 28 × 3 acts = 84 |
| Evaluation association, per act | Act-record identity missing, malformed or wrong but present; act paired to a different authority artifact. | 4 × 3 acts = 12 |
| Provenance-state input, per act | Missing; malformed; well-formed but outside the two-state vocabulary. | 3 × 3 acts = 9 |
| False substitutes, per act | Tree attribution only; Git commit/tag only; specification sign-off only; machine submission; agent assertion. | 5 × 3 acts = 15 |
| Lifecycle, per act | Stale; expired; superseded; revoked. | 4 × 3 acts = 12 |
| Provenance-state mechanics, per act | State (1) not explicitly selected; state (1) with a non-absent A1 identity; claimed state (2) with failed, unavailable or indeterminate correlation. | 5 × 3 acts = 15 |
| State-(1) record semantics, per act | Exact owner phrase missing, malformed or mismatched; recording commit/tag missing, malformed or mismatched. These cases validate trusted record semantics and never claim to prove attendance. | 6 × 3 acts = 18 |
| Consent-specific fields | For observing project, configured repository and observation content class: missing, malformed and wrong but present. | 9 |
| Policy-specific fields | For policy-owning project and policy version: missing, malformed and wrong but present. | 6 |
| Registry-specific fields | For governance home, project, repository, read-only authority and empty write surface: missing, malformed and wrong but present. | 15 |
| **Total** | **Every case above, no “other invalid” bucket.** | **195** |

- **Population totals.** The first seven groups form the closed common
  owner-act population of 55 cases per act.
  - The last three groups add 30 authority-specific cases.

- **Invalid-case outcome.** Any one of those 195 cases in any limb SHALL
  produce zero body reads, a project-model Unknown and the RFC3-16(a)
  contradiction while retaining the authority artifact and invalid act state
  visibly.

- **Exact subjects.** The consent subject SHALL be exactly
  `(observing Syzygy project, configured Butlers repository)` with the
  observation content class.
  - The policy SHALL be the observing project's own exact policy.
  - The registry entry SHALL live in Syzygy's governance plane, name that same
    pair and declare read-only authority with an empty write surface.

- **Scope of the acts.** These acts warrant only use of their exact consent,
  policy and registration.
  - They are never evidence that a read occurred, screening succeeded,
    admitted content is secret-free or a derived claim is true.
  - Later A1 correlation MAY change a later evaluation to state (2), but SHALL
    NOT rewrite the state under which an earlier read occurred.

**Verification.**

- **Case (state and invalid-arm sweep)**: exercise all eight valid
  state-(1)/state-(2) consent/policy/registry triples, all 195 invalid cases
  above and later correlation of a prior state-(1) act, using an injected read
  spy; report all three denominators separately.
- **Observable**: any invalid limb yields zero read calls, Unknown and the
  contradiction; state-(1), state-(2) and mixed all-valid triples permit reads;
  the per-authority states and state-(1) disclosure are identical in the human
  surface and machine answer; later correlation leaves the earlier evaluation
  recorded as state (1).
- **Oracle**: compare a hard-coded expected table, every RFC3-16(b) field,
  explicit A1 identity or absence, registry home/pair/scope/write-surface,
  evaluation inputs, disclosures and read-spy calls across all cases.
- **Oracle independence**: the expected table, authority fixtures and read spy
  live outside the observer and do not import its validator or state
  vocabulary; for state (1), the oracle verifies record semantics and
  disclosure without claiming to prove human attendance.
- **Mutation proof**: for each of the 195 invalid case instances, temporarily
  mutate the implementation to permit the read or suppress Unknown or the
  contradiction and confirm the independent test fails before restoration.
  Separately mutate exact state, exact disclosure, failed-state-(2)
  no-fallback and prior-evaluation history one predicate at a time and retain
  fail-then-restore evidence.
- **Falsifier**: any body is read or fact emitted before all three acts are
  effective; valid state (1) or a mixed triple is rejected; an invalid or
  failed-state-(2) act is accepted or downgraded; a state is hidden, collapsed
  or calls state (1) verified; a digest or tag is treated as attendance proof;
  an act is treated as read, screening or truth evidence; or the registry
  declares a non-empty write surface.

#### Scenario: Missing observation consent blocks content reads

- **WHEN** no effective Butlers observation-consent act exists
- **THEN** the project-shape observer performs zero body reads
- **AND** the project model reports Unknown with the consent reason

#### Scenario: State-(1) authorities permit reads with the trust gap visible

- **WHEN** all three exact authorities carry valid state-(1) human owner acts
- **THEN** the project-shape observer may perform the bounded body reads
- **AND** both surfaces expose every state as owner-adopted and the exact
  same-tree-forgeability disclosure

#### Scenario: Mixed valid authority states permit reads

- **WHEN** the exact consent, policy and registry acts are all valid but use a
  mixture of state (1) and state (2)
- **THEN** the project-shape observer may perform the bounded body reads
- **AND** both surfaces preserve each authority's distinct exact state

#### Scenario: Failed state-(2) correlation blocks without fallback

- **WHEN** any authority claims state (2) and its A1 correlation fails
- **THEN** the project-shape observer performs zero body reads
- **AND** the invalid act does not downgrade to state (1)

#### Scenario: Later correlation preserves prior authorization history

- **WHEN** a later evaluation correlates an authority previously used in
  state (1)
- **THEN** the later evaluation may render that authority in state (2)
- **AND** the earlier evaluation remains recorded as state (1)

```yaml
warrants:
  primary: SEC-5
  doctrine: [VIS-2, VIS-4, SEC-2, SEC-5]
  contracts: [RFC2-1, RFC3-7, RFC3-16, "RFC3-16(a)", "RFC3-16(b)", "RFC3-16(c)", RFC3-30, RFC4-3, RFC4-7, RFC5-12, RFC5-16]
  policies: [CC-BAR-5, CC-SEC-5, CC-SEC-6, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31, PWB-STATE1-AMENDMENT-DIR-2026-09-02]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-006 — Project-shape content stays contained, inert and bounded

Group: Admission. Form: **prohibition**.

- **Containment.** The POC SHALL read only exact Git objects addressed by
  normalized repository-relative paths inside the consented repository.
  - It SHALL NOT follow absolute paths, traversal, NUL-bearing paths,
    working-tree symlinks or submodules; execute observed content; or emit
    active HTML, SVG, scripts, event handlers or unsafe URL schemes.

- **Inert code contexts.** Inline code spans and fenced code blocks SHALL be
  inert Markdown contexts: markup-like examples inside them SHALL NOT alone
  cause active-content exclusion and SHALL never be interpreted as markup or a
  link.
  - Secret detectors SHALL scan the complete transient source bytes, including
    those contexts, before parsing.

- **Active content.** Outside inert-code contexts, an HTML element, comment or
  declaration; SVG; script; event-handler attribute; or an unsafe
  `javascript:`, `vbscript:`, `data:` or `file:` scheme in a Markdown
  destination, autolink or HTML attribute SHALL exclude the whole source.

- **Code-context profile.** Code contexts SHALL use this exact UTF-8
  line-oriented profile.
  - A fenced opener is zero to three spaces followed by at least three
    identical backticks or tildes; a closer is zero to three spaces, the same
    character repeated at least the opener length, then spaces only.
  - A backtick opener's trailing info text SHALL contain no backtick.
  - The first qualifying closer ends the fence; an unclosed fence or invalid
    backtick info string is malformed and excludes the source.
  - Outside fences, an inline code span starts with a run of one or more
    backticks and closes only at the next run of exactly the same length;
    backslashes do not escape a delimiter and runs of a different length are
    content.
  - An unclosed span is malformed and excludes the source.
  - Indented code, HTML `<code>` elements and every other construct are not
    inert contexts.
  - The context mask SHALL affect only active-content detection, never secret
    scans.

- **Resource envelope.** The registry SHALL declare one evaluation-wide
  resource envelope.
  - Source count SHALL cover the complete manifest; per-source bytes SHALL
    cover each exact blob; total bytes SHALL use one cumulative
    phase-A-plus-phase-B counter and count each
    `(repository-relative path, object id)` body once; index depth SHALL cover
    discovery; deterministic parse work SHALL count complete source traversals
    from the registry's closed pass list and SHALL NOT depend on elapsed
    wall-clock time.
  - A complete traversal by a helper SHALL be charged to a named pass;
    repeating a named pass counts again; a traversal not in the list is
    forbidden.

- **Ceilings and breaches.** Final encoded human HTML and machine JSON SHALL
  each have an explicit byte ceiling.
  The evaluation response envelope includes the Polaris human view, full
  machine answer, derived Polaris presentation view and agent briefing view.
  - A source or input breach SHALL keep the complete source population counted
    and every dependent fact Unknown.
  - A final-output breach of an evaluation response SHALL return only a
    bounded typed failure envelope carrying evaluation identity, limit
    identity, declared value, observed value and population counts.
    It SHALL NOT truncate or emit a success-shaped model.
  - Every breach of the evaluation resource envelope SHALL make PWB-REQ-021
    readiness false.
  - The recorded generation draft member in PWB-REQ-020 SHALL use its own
    encoded response ceiling outside the evaluation resource envelope. Its
    bounded editorial refusal SHALL NOT record an evaluation resource breach
    or change PWB-REQ-021 readiness.

**Verification.**

- **Case (counterexample sweep)**: exercise every prohibited path/content form,
  the same markup-like bytes inside inline/fenced code, a secret sentinel in
  each code context, every limit at `limit - 1`, `limit`, and `limit + 1`,
  phase-A/phase-B cumulative carry-over, duplicate-object/different-path
  accounting, every named parse pass, an unregistered/repeated helper traversal
  and the final-output sinks for the human view, full machine answer,
  derived Polaris presentation view and agent briefing view. Hold a ready
  evaluation fixed and breach the independent editorial ceiling by itself.
- **Observable**: no request escapes the Git object reader, no active sentinel
  reaches a sink, and every rejected/limited source stays visible as Unknown.
- **Oracle**: injected Git/read/render spies, context-independent secret scans,
  complete sink-byte scans, a separately accumulated resource ledger and exact
  final encoded-byte counts decide.
- **Oracle independence**: malicious paths, content, limits and spies are
  supplied outside production parsing/rendering code.
- **Falsifier**: host filesystem access, submodule/symlink traversal, executed
  active content, unsafe URL output, a code-context secret admitted, an elapsed-
  time-dependent result, a reset/double-counted byte ledger, an oversized or
  truncated success response, or a vanished rejected source.

#### Scenario: Active repository content remains inert

- **WHEN** an admitted Markdown source contains raw active HTML or an unsafe URL
- **THEN** no active content reaches Polaris, JSON, logs, caches or records
- **AND** the affected source remains counted with an exclusion or Unknown reason

#### Scenario: Markup examples in code remain inert

- **WHEN** an otherwise classifiable Markdown source contains HTML, SVG,
  event-handler or unsafe-URL examples only inside valid inline code spans or
  fenced code blocks and no secret detector matches
- **THEN** the source is not excluded solely for those example bytes
- **AND** both output sinks encode them as text and never interpret them as
  markup, script, handler or link

#### Scenario: Resource breach is bounded and explicit

- **WHEN** any evaluation-wide input, deterministic parse-work or final-output
  ceiling for the evaluation is exceeded
- **THEN** the evaluation names the exact limit and counts the affected
  population as Unknown without emitting a partial success-shaped answer
- **AND** human and machine responses stay within their own declared encoded-
  byte ceilings and cold-open readiness is false

#### Scenario: Recorded editorial overflow leaves a ready evaluation unchanged

- **WHEN** a complete project-shape evaluation is ready and only the recorded
  generation draft member exceeds its independently declared ceiling in its
  final encoded response
- **THEN** that member returns only its bounded editorial refusal under
  PWB-REQ-020, with no draft bytes or evaluation response event
- **AND** the same evaluation's state and readiness remain byte-identical

```yaml
warrants:
  primary: SEC-3
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-3, SEC-5]
  contracts: [RFC2-1, RFC2-23, RFC4-4, RFC5-16, RFC5-17, RFC5-19]
  policies: [CC-BAR-5, CC-SEC-5, CC-SEC-6, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-007 — Every project claim carries its complete epistemic state

Group: Truth. Form: **invariant**.

- **Complete tuple.** Every project entity and project-fact claim SHALL have a
  stable semantic Claim identity plus an evaluation instance, be challengeable
  with resolvable support, and carry the closed label, tier, exactly one
  primary reason, zero or more closed secondary reasons, freshness, challenge
  state and evaluation identity that govern it.
  - Unknown reasons SHALL use RFC2-24 values verbatim and expose their
    resolution routes.

- **Aggregates.** Aggregates SHALL disclose label, tier, freshness and
  separate primary/secondary reason counts without a headline status,
  composite maturity or inferred success.
  - Default Polaris status presentation SHALL not render trends, metric walls
    or count walls; coverage counts remain available on demand.

- **Dismissal records.** A claim MAY carry the `dismissed-by-decision` sibling
  surface state, and only under a dismissal record: an attributed human
  decision that names the dismissed claim's semantic Claim identity and the
  primary reason it dismisses, states a reason and an expiry instant, and is
  committed to the governed plane.
  - Every dismissal record present in the governed plane at an evaluation's
    snapshot is an identified input of that evaluation.
  - When an evaluation cannot read that record set, or no governed-plane home
    for dismissal records is designated, it dismisses no claim and SHALL
    disclose its dismissed count and the count of each record class below as
    Unknown, never as zero.
  - Only a claim whose label is Unknown MAY be dismissed, and never one whose
    primary reason is `contradicted-pending-adjudication`, which leaves only
    by owner adjudication, or `challenge-suspended`, which leaves only through
    its challenge's resolution.
  - Nothing else dismisses a claim: not a view preference, a query parameter,
    browser or daemon state, an owner note or a model assertion.

- **Effect.** A dismissal is in effect at an evaluation only while all three
  hold: the evaluation carries the claim identity the record names, the
  evaluation's as-of instant is earlier than the record's expiry instant, and
  the claim's primary reason is the one the record dismissed, which only an
  Unknown claim can meet, since only an Unknown claim carries a primary
  reason.
  - The evaluation SHALL decide this from its own as-of instant and never from
    the instant a page or answer is read, so a dismissal lapses only through a
    new identified evaluation.

- **Rendering under a dismissal.** While a dismissal is in effect, the sibling
  state replaces the claim's status rendering and never its facts: the claim's
  label, tier, primary and secondary reasons, resolution route, freshness,
  challenge state, claim identity and evaluation identity stay visible and
  unchanged beside the dismissal's reason, expiry instant, author and record
  identity, on the same surface as the claim and without further disclosure,
  identically in the human and machine views.
  - When more than one record is in effect for the same claim, each is
    disclosed that way beside the claim and the claim is counted once as
    dismissed.
  - A dismissal SHALL not change any tuple value, render as a positive,
    resolved, aligned or current state, or count as resolved or favourable in
    any aggregate.
  - Dismissed members SHALL remain in every per-label, tier, freshness and
    reason count of an aggregate, and SHALL additionally be counted and
    expandable as a sibling state.

- **Records that dismiss nothing.** A record that dismisses nothing is
  disclosed in exactly one of three classes, each distinct from the others and
  from a dismissal in effect, identically in the human and machine views.
  - The classes are tested in order, refused first, then bound to a retired
    identity, then lapsed, and a record is disclosed in the first class whose
    test it meets.
  - It is a refused record when it lacks an author, reason, expiry instant,
    claim identity or dismissed primary reason; when it does not itself state
    that its author is a human, as with every record whose stated author is a
    model, agent or automated process, since the evaluation takes the author's
    kind from the record alone and never infers it; when its expiry instant is
    not a readable instant or its dismissed primary reason is not one of the
    closed Unknown reasons; or when it itself names, as the reason it
    dismisses, a primary reason that may not be dismissed.
  - A record is never refused because of the state of the claim it names.
  - A refused record is disclosed among the evaluation's refused records with
    its record identity, the test that refused it and whatever author, reason,
    expiry instant and claim identity it states.
  - Otherwise it is bound to a retired identity when the evaluation records
    the claim identity it names as retired by a split or merge; it is never
    transferred to a successor, it is disclosed beside the retirement record,
    and dismissing a successor needs a new record.
  - Otherwise it is a lapsed record when the evaluation's as-of instant is not
    earlier than its expiry instant, the evaluation does not carry the claim
    identity it names, or the claim's primary reason is not the one it
    dismissed, including because the claim is not Unknown or its primary
    reason is one that may not be dismissed.
  - A lapsed record is disclosed with its reason, expiry instant, author,
    record identity and the condition that lapsed it, beside the claim when
    the evaluation carries it and otherwise among the evaluation's lapsed
    records; the condition names the test that failed and never states whether
    the record once took effect, so a record whose claim or reason never
    matched is lapsed under the same condition as one whose claim or reason
    changed.

**Verification.**

- **Case (sweep)**: enumerate every project entity, claim and aggregate across
  two evaluations of the same semantic subjects, including fixtures for every
  admitted label, tier, reason, freshness, challenge and sibling state plus
  out-of-vocabulary and missing-currency cases, and dismissal records that
  are in effect, lapse at or after their expiry instant, outlive a change of
  the dismissed primary reason, name a claim identity the evaluation does not
  carry, share one claim, are bound to a retired identity, or are refused,
  including for an author not stated to be human or an unreadable expiry
  instant, and a record set that cannot be read.
- **Observable**: human and machine views expose identical complete tuples;
  invalid/missing currency stays Unknown and aggregates expand to members.
- **Oracle**: compare each tuple and tier meaning to independent literal
  vocabularies and provenance-verified currency inputs; verify stable semantic
  identity across the two evaluation instances; exhaust challenge/sibling
  separation, aggregate label/tier/freshness/reason counts and supports links;
  decide each dismissal record against each evaluation's own as-of instant
  with the checker's own statement of the rule; zero invalid, missing or
  folded values decides.
- **Oracle independence**: the checker hard-codes the accepted vocabularies and
  reads captured authority/evidence, importing no production vocabulary.
- **Falsifier**: a positive claim lacks current support, a tuple field is
  absent/out of vocabulary, a reason has no route, Unknown is folded into a
  total, an aggregate claims its own headline status, or a dismissal changes
  a tuple value, takes effect without a governed-plane record, lapses or
  persists by reading time rather than by evaluation, hides the dismissed
  claim's facts, leaves an aggregate's label, tier, freshness or reason
  counts, counts as resolved or favourable in an aggregate, or discloses a
  record that dismisses nothing in any class but the first, in the stated
  order, whose test it meets, or an unreadable record set yields a dismissed
  or record-class count of zero.

#### Scenario: No effective currency bound is disclosed outside freshness

- **WHEN** a project claim's class has no currency-bound declaration with
  effective owner-act provenance at the evaluation's as-of instant
- **THEN** the claim renders `Unknown` with primary reason
  `no-currency-bound-declared`, exposes the exact resolution route `Declare
  the bound in quality policy`, and retains its tier, challenge state,
  semantic claim identity and evaluation identity
- **AND** the missing effective bound is disclosed as a named, expandable fact
  of the render outside the claim's freshness slot; no `fresh`, `stale`,
  `broken`, `superseded` or fifth value is minted, inferred or force-fit for
  that condition
- **AND** a present declaration that lacks effective owner-act provenance keeps
  its RFC2-9 route to the owner as a contradiction beside the exact route
  above, and neither route replaces the other
- **AND** for this condition only, that outside-slot disclosure is the complete
  presentation where this requirement otherwise names freshness; every other
  tuple obligation remains, and no aggregate absorbs the claim into a current
  or favourable value, omits its primary reason count or hides its route
- **AND** an aggregate that has a member under this condition discloses, apart
  from its per-freshness-state counts, the count of members under this
  condition, so that those counts and that count together equal its
  membership; it never derives a freshness value from its other members, never
  shows the unbounded members as zero, and presents them only through the same
  outside-slot named disclosure, carrying that count and the stated reason
  `no-currency-bound-declared`, never as a freshness value of its own

#### Scenario: Missing current evidence remains explicit Unknown

- **WHEN** a declared project fact lacks evidence under its current currency bound
- **THEN** its claim renders Unknown with the exact primary reason and route
- **AND** its tier, freshness and evaluation identity remain visible

#### Scenario: A dismissal lapses only through a new evaluation

- **WHEN** a dismissal record for an Unknown claim states an expiry instant,
  one evaluation's as-of instant falls before that instant and a second
  evaluation's as-of instant equals it exactly
- **THEN** the first evaluation renders the claim `dismissed-by-decision`
  beside its unchanged tuple and the dismissal's reason, expiry instant,
  author and record identity, and reading the first evaluation again after
  the expiry instant has passed renders the same claim state
- **AND** the second evaluation renders the claim without the sibling state
  and discloses the record as lapsed, and each evaluation carries the tuple
  values it derives from its own snapshot and as-of instant, none of them
  changed by the dismissal

#### Scenario: A dismissal replaces the rendering, never the facts

- **WHEN** a dismissal is in effect for a claim
- **THEN** the human and machine views carry the same sibling state and the
  same complete tuple on the claim's own surface, and every aggregate keeps
  the claim in its per-label, tier, freshness and reason counts, counts it
  additionally as dismissed and never counts it as resolved or favourable
- **AND** a record without an author, reason or expiry instant, a record
  whose stated author is a model, a record whose expiry instant is not a
  readable instant, and a record whose own dismissed primary reason is
  `contradicted-pending-adjudication` or `challenge-suspended`, each dismiss
  nothing and are disclosed among the evaluation's refused records

#### Scenario: A record that no longer applies is lapsed or retired, never refused

- **WHEN** a complete dismissal record names a primary reason that is no
  longer the claim's primary reason at an evaluation, a second complete
  record names a claim identity that the evaluation records as retired by a
  split or merge, and a third complete record names a claim identity the
  evaluation neither carries nor records as retired
- **THEN** the first record dismisses nothing and is disclosed beside the
  claim as lapsed, with the condition that lapsed it, even when the claim's
  new primary reason is one that may not be dismissed
- **AND** the second record is never transferred to a successor and is
  disclosed as bound to a retired identity beside the retirement record, the
  third is disclosed as lapsed with the condition that the evaluation does
  not carry its claim identity, and no record is disclosed as refused

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-6, VIS-7]
  contracts: [RFC1-12, RFC1-18, RFC1-19, RFC1-20, RFC1-24, RFC1-25, RFC2-1, RFC2-9, RFC2-10, RFC2-15, RFC2-23, RFC2-24, RFC2-25, RFC6-14, RFC6-17, RFC7-16, RFC7-33]
  policies: [CC-BAR-3, CC-BAR-4, CC-TEST-5, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-004 — Conflicting declarations are disclosed and precedence is explicit

Group: Coverage. Form: **invariant**.

- **Closed fact population.** The POC SHALL admit project facts only from this
  closed population: `item:<class>:<declared-key>` and `count:<class>` for
  each of PWB-REQ-002's nine extraction classes; `catalog-count:<catalog-key>`
  for each of the nine literal V1 catalog headings; and
  `project-account:<key>` for `purpose`, `promises`, `refusals`,
  `architecture`, `v1-scope` and `v1-success`.
  - Every declaration SHALL be emitted by the extractor assigned to an
    admitted source; an injected or unrecognized fact, class, key, catalog or
    account key SHALL mint nothing.

- **Root-index counts.** The root-index extractor SHALL mint only two stated
  count declarations: under the exact H2 `Key Architectural Facts`, one
  unordered item whose leading bold label is `<decimal> daemons` and whose own
  text contains the exact cardinal form
  `<decimal> staffers ... + <decimal> domain butlers` SHALL emit
  `catalog-count:Staffers` and `catalog-count:Butlers`.
  - Each V1 catalog heading SHALL emit the corresponding
    `catalog-count:<catalog-key>` derived declaration.
  - No other root prose, number, heading or table SHALL mint a fact.

- **Precedence table.** The POC SHALL admit precedence only from the root
  index's exact H3 `Precedence Order When Layers Disagree` and one pipe table
  with the exact columns `#`, `Layer`, `Owns`, `Home`.
  - It SHALL emit the ordered layer rules only when rows 1 through 7 each
    occur once and every layer/home is unique.
  - Rows 1 through 5 SHALL use their exact normalized repository-relative root
    literals; row 6 SHALL use the exact `roster/{butler}/` template expanded
    only for a declared roster key; row 7 SHALL use the exact inert
    `src/, alembic/, tests/` literal and owns no admitted fact.
  - For a conflicting fact, a rule SHALL apply only when each row's `Layer`
    raw cell is exactly one bold span, and its bold content plus the `Owns`
    and `Home` semantic text equal the registry's exact seven-row vocabulary.
  - Semantic text SHALL trim outer ASCII whitespace and unwrap only complete
    inline code spans, preserving case, punctuation and internal whitespace;
    no other Markdown or prose normalization is allowed.

- **Owning layer.** Exactly one declaration must be under the lowest-numbered
  expanded home with at least one admitted source assigned to that fact family
  by the registry's closed twenty-entry family map.
  - The map SHALL name `item:<class>` and `count:<class>` separately for all
    nine classes: project-account-section, principle, success-criterion and
    catalog-entry item/count families map to row 1; design-contract item/count
    to row 2; baseline-spec item/count to row 3; craft-policy item/count to
    row 4; topology-component item/count to row 5; roster-identity item/count
    to row 6; and the separate `catalog-count` and `project-account` families
    to row 1.
  - Row 7 owns no admitted fact in this content class.
  - Mixed-family prose or an unrecognized `Owns` value SHALL invalidate the
    table rather than extend the map.
  - The root summary is non-owning and SHALL defer to that uniquely applicable
    owning layer; an unlisted source SHALL own nothing.
  - Any missing, malformed, duplicated, out-of-population, self-referential,
    inapplicable or equally ranked rule SHALL select no effective declaration.

- **Disagreement.** WHEN two admitted Butlers artifacts disagree about one
  closed project fact, Polaris SHALL expose every declaration and source
  anchor and the disagreement.
  - It SHALL identify an effective statement only when exactly one applicable
    admitted precedence outcome selects it; otherwise the fact SHALL remain
    Unknown.

**Verification.**

- **Case (population and counterexample sweep)**: exhaust the four fact
  families and their closed keys; observe the exact eight-versus-nine
  `catalog-count:Butlers` declarations; then exercise no rule, one valid rule,
  every rejected rule arm and two applicable rules that disagree.
- **Observable**: Polaris and the machine answer show both values and sources;
  the first case names the precedence basis and the second renders Unknown.
- **Oracle**: independently parse the admitted source anchors into the closed
  fact/rule tables and compare the complete declaration multiset, considered-
  rule outcomes, result and both human/machine forms.
- **Oracle independence**: the checker hard-codes the four fact families,
  twenty-four fixed keys, twenty fact-family mappings, the two root headings,
  cardinal pattern, seven rule ordinals, four rule columns and rejection arms;
  it imports no
  production vocabulary or injected production declaration/rule value.
- **Falsifier**: an unrecognized fact or rule mints state, one declaration is
  hidden, the eight-versus-nine conflict disappears, a winner is selected
  without exactly one applicable outcome, or disagreement renders agreement.

#### Scenario: Stale summary does not silently replace V1 scope

- **WHEN** a summary count disagrees with the authoritative V1 declaration
- **THEN** Polaris exposes the disagreement and both sources
- **AND** any effective count cites the documented precedence rule that chose it

#### Scenario: Eight versus nine follows the declared layer rule

- **WHEN** the admitted root summary declares eight domain butlers and the
  admitted Heart and Soul V1 `Butlers` catalog derives nine, and the admitted
  root precedence table assigns scope boundaries to Heart and Soul at row 1
- **THEN** both declare `catalog-count:Butlers` with their exact source anchors
- **AND** both channels render nine as effective only with the row-1 precedence
  citation while preserving eight as the superseded declaration

#### Scenario: Conflict remains Unknown without one applicable outcome

- **WHEN** two closed declarations disagree and no admitted rule applies or
  multiple applicable rules select different declarations
- **THEN** both declarations and every considered-rule outcome remain visible
- **AND** both channels render `contradicted-pending-adjudication`

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2, VIS-7]
  contracts: []
  policies: [CC-BAR-3, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-032]
```

### Requirement: PWB-REQ-010 — Polaris opens with the whole project

Group: Presentation. Form: **state projection/query**.

WHEN Polaris is opened, it SHALL first present Butlers' purpose, promises,
non-goals, architecture, V1 scope and success criteria before presenting any
single capability's detail.

- **Opening index.** The first reading level SHALL begin with an index of
  exactly nine rows, one for each PWB-REQ-021 answer identity, in the order
  and to the targets this table declares. No run, reader or model decides a
  row's target.

  | Identity | Row names | Target |
  |---|---|---|
  | `why` | purpose | the purpose statements |
  | `promises` | promises | the promise statements |
  | `refusals-and-rule` | non-goals | the non-goal statements |
  | `capabilities-and-fit` | capabilities | the capability catalog |
  | `exact-requirement` | exact requirements | the first link, in document order, to an exact requirement's text |
  | `unknown-or-contradiction` | gaps | the opening Unknown aggregate |
  | `claim-strength` | claim strength | the legend naming each epistemic label, tier and freshness state |
  | `architecture-and-groups` | architecture | the architecture statements |
  | `v1-success` | V1 success | the V1 scope and success-criteria statements |

  - Each row's visible text begins with its declared row name, exactly as
    the table spells it, character for character and in the same case, and
    the row's offset, or its statement that its target is not rendered,
    follows the name. Each row routes to the first element of its target:
    the target's heading when it has one, otherwise its first element in
    document order.
  - Row names are `action-label` strings; each offset and the stopping line
    is a `scope-instruction` string; the text of a row whose target is not
    rendered is an `epistemic-disclosure`. All of them obey PWB-REQ-012,
    whose limit of one entry `scope-instruction` counts only the statement
    of the POC bound. The index precedes the PWB-REQ-014 narrative tree and
    is not one of its narrative units.
  - A row whose target is not rendered at that evaluation SHALL say so and
    route nowhere; it SHALL NOT route to a substitute.

- **Reach offsets.** Each row whose target is rendered SHALL show the word
  offset at which its target begins: the number of counted words that
  precede the target's first element in document order. A row whose target
  is not rendered shows no offset. Exactly one stopping line SHALL stand at
  the place the next item fixes. Where any indexed target is rendered, the
  line gives the largest offset and the page's word total, and nothing else
  about the index.
  - The target that sets the line is the rendered target whose offset is
    largest; where two share the largest offset, it is the one whose first
    element comes later in document order. The line stands immediately
    after the outermost element that contains the first element of the
    target that sets the line, that first element itself included, and is
    either a `details` element closed on first load or a `p`, heading
    (`h1` to `h6`), `ul`, `ol`, `dl` or `table` element; where no such
    element contains it, the line stands immediately after that first
    element. Where no indexed target is rendered, the line stands
    immediately after the index and gives only the word total.
  - The stopping line's visible text is its numbers and their unit, and
    nothing else. "Stopping line" is this specification's name for it and
    is never shown on the page.
  - Words are counted by one declared method, over the document as the
    browser holds it after load, with every `details` element in its
    first-load state, at the viewport width and height the page has when it
    loads. The offsets and total a page shows SHALL be those of that
    viewport; an oracle declares the viewport it ran at and publishes it
    with its result. A word is a maximal run of non-whitespace characters
    in a text node, counted in document order from the start of the body.
  - Excluded from the count: text inside `script`, `style`, `template` and
    `noscript` elements; inside any element with the `hidden` attribute,
    `aria-hidden="true"` or a computed `display: none`; any text node whose
    parent element's computed `visibility` is not `visible`; inside a
    `details` element closed on first load, except its `summary`, which
    counts; and the index rows and stopping line themselves.
  - The total counts the same population over the whole body.
  - The index, its offsets and the stopping line are presentation
    measurements. They carry no epistemic tuple, enter no PWB-REQ-020 parity
    family and no PWB-REQ-021 record or readiness arm, and SHALL NOT state or
    imply that any prompt is, or can be, answered: the walkthrough verdict
    stays the owner's (RFC7-31).
  - [Unknown] Which offsets and total Butlers' Polaris would show today: no
    current figure is quoted here. They are measured on a fresh
    private-daemon capture at a named commit when this is implemented.

**Verification.**

- **Case**: load Polaris with a model containing project statements and one or
  more capability deep dives; separately, render the first reading level at
  an evaluation where every indexed target renders, at one where the opening
  Unknown aggregate is absent, at one where two targets share the largest
  offset, at one where the target that sets the stopping line begins inside
  a `details` element closed on first load, and at one where no indexed
  target renders.
- **Observable**: the first reading level answers the project questions and
  routes to the catalogs; capability detail is subordinate; the first reading
  level begins with the index, whose nine rows appear in the declared order
  with their names, targets and offsets, and one stopping line stands where
  this requirement places it.
- **Oracle**: inspect the heading order and entity references against an
  independently enumerated project-level fact set. Separately, an independent
  word counter applies the declared method to the document after load and
  recomputes every row offset and the total, and each row's name and target
  are compared with this requirement's table, never with the renderer's own
  mapping; exactly one stopping line must stand where this requirement places
  it and carry the largest recomputed offset, or, where no indexed target
  renders, only the recomputed total.
- **Oracle independence**: expected facts and order come from RFC7-13 and the
  machine model, not the rendered page; expected index names and targets come
  from this requirement's table, the targets located by a recognizer whose
  selectors, and every heading string they match, are published with the
  oracle before it runs and key only on visible heading text, on claim
  identities the machine answer serves and on the PWB-REQ-011 exact-source
  route form, never on an attribute, class or identifier the renderer emits
  to mark an index target; and expected offsets come from a word counter
  that shares no code with the renderer.
- **Falsifier**: the entry opens on one capability, omits a project-level
  category, or requires reading a capability deep dive to learn what Butlers is;
  the index is present but does not begin the first reading level; an index
  row is missing, duplicated or out of order, its text does not begin with
  its declared row name exactly, or it is routed to a target other than the
  declared one; an unrendered target's row does not say that its target is
  not rendered, routes anywhere or shows an offset; an offset or total
  differs from the independent count; the stopping line is missing, repeated
  or misplaced, or its offset is not the largest; where no indexed target
  renders, the stopping line gives anything but the word total; the stopping
  line shows any text beyond its numbers and their unit; the stopping line
  states or implies that a prompt is answered; or an offset is presented as
  a claim, a parity fact or a walkthrough fact.

#### Scenario: WhatsApp is a drill-down, not the project account

- **WHEN** the existing WhatsApp capability slice is present
- **THEN** the Polaris entry explains Butlers before linking to that slice
- **AND** the slice is labeled as one capability within the complete catalog

#### Scenario: One opening Unknown aggregate, reconciled with members

- **WHEN** Polaris's first reading level renders an aggregate over the Unknown
  project-shape claims one evaluation holds, before the first capability
  catalog
- **THEN** exactly one such aggregate is rendered there, it displaces and
  defers no project-level category of this requirement, and it reads only that
  same evaluation's machine claims
- **AND** it discloses its own label, tier, freshness and separate primary and
  secondary reason counts as PWB-REQ-007 requires of an aggregate, claims no
  headline status, and exposes every counted Unknown reason's resolution route
- **AND** its member population and its primary and secondary reason counts
  equal those of the claims it names at that evaluation, every counted member
  stays separately disclosed at its own claim and reachable from the aggregate,
  and the machine answer carries the same aggregate under PWB-REQ-020

#### Scenario: The opening index shows where each project question's material begins

- **WHEN** Polaris renders its first reading level at an evaluation where
  every indexed target renders
- **THEN** it begins with nine rows, one per PWB-REQ-021 answer identity, in
  the declared order, each beginning with its declared row name, routing to
  its declared target and showing that target's word offset by the declared
  method
- **AND** exactly one stopping line stands at the place this requirement
  fixes for the target that sets the line: immediately after that target's
  first element, or after the outermost closed `details`, `p`, heading,
  `ul`, `ol`, `dl` or `table` element containing it; the line gives the
  largest offset and the page's word total, and claims nothing about
  whether any prompt is answered

#### Scenario: An unrendered index target is stated, not substituted

- **WHEN** the opening Unknown aggregate is absent at an evaluation where
  every other indexed target renders
- **THEN** the `gaps` row says its target is not rendered, shows no offset
  and routes nowhere
- **AND** each of the other eight rows still routes to its declared target
  and shows that target's word offset by the declared method

#### Scenario: A tie on the largest offset is broken by document order

- **WHEN** two rendered targets share the largest offset at an evaluation
- **THEN** the target that sets the stopping line is the one whose first
  element comes later in document order
- **AND** exactly one stopping line stands at the place this requirement
  fixes for that target, giving the shared offset and the page's word total

#### Scenario: A last-beginning target inside a closed disclosure moves the line after it

- **WHEN** the first element of the target that sets the stopping line lies
  inside a `details` element closed on first load
- **THEN** exactly one stopping line stands immediately after the outermost
  element containing that first element that is a closed `details`, `p`,
  heading, `ul`, `ol`, `dl` or `table` element, so that no closed `details`
  element contains the line
- **AND** the line gives the largest offset and the page's word total

#### Scenario: With no indexed target rendered, the stopping line gives only the total

- **WHEN** no indexed target is rendered at an evaluation
- **THEN** every row says its target is not rendered, shows no offset and
  routes nowhere
- **AND** exactly one stopping line stands immediately after the index and
  gives only the page's word total

```yaml
warrants:
  primary: RFC7-1
  doctrine: [VIS-1, VIS-3]
  contracts: [RFC7-1, RFC7-6, RFC7-13, RFC7-15]
  policies: [CC-BAR-3]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-030]
```

### Requirement: PWB-REQ-011 — Project summary, catalogs and exact sources are progressively reachable

Group: Presentation. Form: **invariant**.

- **Reading levels.** Polaris SHALL provide a project summary, complete
  project catalogs, capability deep dives and exact authoritative artifacts as
  progressively deeper reading levels.
  - A reader who stops at any level SHALL retain a true, coarser account.

- **Render modes.** The exact-source route SHALL serve every project-shape
  source the evaluation admitted as a classified blob, in exactly one render
  mode drawn from the closed set `requirement-sections`, `whole-body`:
  `requirement-sections` for a baseline `openspec/specs/*/spec.md` source and
  `whole-body` for every other admitted source.

- **Withheld sources.** A source whose record outcome is excluded SHALL NOT be
  served in any mode; it SHALL stay counted with its revision-bound identity,
  its content digest and its fixed exclusion reason, and no route or sink
  SHALL carry any of its body bytes.

- **Gates.** Every mode SHALL apply the same authority, exact-object,
  secret-detection and inert-content gates to the complete transient body
  before encoding any part of it; a failed gate SHALL leave that body Unknown
  with its reason and SHALL grant no wider content-class access.

- **Scroll anchors.** Each served mode SHALL expose a scroll anchor for each
  reading unit a citation can name; an anchor is presentation only, SHALL NOT
  remove, narrow or reorder what the route serves without it, and SHALL NOT
  enter, replace or qualify any source, claim or narrative anchor identity.

- **Machine recovery.** Each served route's mode, source identity and each
  refusal's reason SHALL be recoverable, per rendered tuple, from the same
  evaluation in the machine answer.

**Verification.**

- **Case (sweep)**: start from every project-level catalog category and follow
  one declared item through each available depth; separately, request the
  exact-source route once for every source in the complete source population,
  admitted and excluded alike.
- **Observable**: each path resolves from summary to catalog to detail to exact
  source without changing the fact's identity or epistemic state; each source's
  served mode, or its refusal reason, is recoverable in both channels.
- **Oracle**: enumerate every category and compare path targets to the machine
  answer and source anchors; the complete path population decides. Separately
  partition the complete source population into served and refused, compare
  each served body to the exact Git object its identity names and each
  refusal to that source's recorded outcome, and report both denominators;
  the complete source population decides.
- **Oracle independence**: categories and anchors come from the source model,
  while expected depth semantics come from RFC7-13/14/17; the served/refused
  partition and every expected body come from the evaluation's own source
  records, never from the route's output.
- **Mutation proof**: independently inject a served excluded source, a mode
  outside the closed set, a mode applied to the wrong source class, a body
  encoded before a gate ran, an anchor that removes or reorders served content,
  and an anchor used as an anchor identity; confirm the oracle fails before
  restoration and report both denominators for every run.
- **Falsifier**: a category is unreachable, a link resolves to a different
  identity, a coarser level overstates the deeper source, an excluded source is
  served in any mode, a served mode is outside the closed set or wrong for its
  source class, or an anchor narrows what the route serves or serves as an
  identity.

#### Scenario: Capability reaches exact requirements

- **WHEN** a reader opens a declared capability from the catalog
- **THEN** its detail links to the governing requirement identities
- **AND** exact requirement text remains reachable without treating Polaris as authority

#### Scenario: Consented baseline requirement renders verbatim

- **WHEN** the requested requirement belongs to a baseline
  `openspec/specs/*/spec.md` exact Git object already selected by the signed
  source population and the existing `declared-project-shape-text` authority,
  exact-object, secret and inert-content gates all admit it
- **THEN** Polaris may transiently encode only that requirement and its
  scenarios verbatim after verifying their source identity
- **AND** it stores, logs, caches and returns no unselected body bytes; a failed
  gate leaves the exact text Unknown and grants no wider content-class access

#### Scenario: Consented non-baseline source renders whole-body

- **WHEN** the requested source is an exact Git object already selected by the
  signed source population, is not a baseline `openspec/specs/*/spec.md`
  source, was admitted by this evaluation as a classified blob, and the
  existing `declared-project-shape-text` authority, exact-object, secret and
  inert-content gates all admit its complete transient body
- **THEN** Polaris may transiently encode that body verbatim in the
  `whole-body` mode after verifying its source identity
- **AND** it stores, logs, caches and returns no other body bytes; a failed
  gate leaves that body Unknown with its reason and grants no wider
  content-class access

#### Scenario: Withheld source stays digest-only

- **WHEN** the requested source's record outcome is excluded
- **THEN** the route serves no body in any mode and names that source's fixed
  exclusion reason
- **AND** the source keeps its revision-bound identity and content digest in
  both channels, the source denominator is unchanged, and no route or sink
  carries any of its body bytes

#### Scenario: A citation lands on the unit it names

- **WHEN** a citation names one reading unit of a source the route serves
- **THEN** the route exposes that unit's scroll anchor as the citation's target
- **AND** the route serves exactly the units it serves without the anchor, in
  the same order

```yaml
warrants:
  primary: RFC7-13
  doctrine: [VIS-1, VIS-3, VIS-7]
  contracts: [RFC1-26, RFC3-27, RFC3-28, RFC6-20, RFC6-21, RFC7-13]
  policies: [CC-BAR-3]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-031]
```

### Requirement: PWB-REQ-012 — Owner-facing copy is direct and concise

Group: Presentation. Form: **prohibition**.

- Every owner-visible Polaris string SHALL carry exactly one role from the
  closed set `project-fact`, `epistemic-disclosure`, `action-label`,
  `scope-instruction`.
- Headings SHALL contain at most six words and entry ledes at most twenty.
- Heading, lede and notice strings SHALL NOT contain the case-insensitive
  words `page`, `document`, `reading`, `section`, `movement` or
  `presentation`.
- At most one entry `scope-instruction` may state the POC bound; each
  interactive control may carry one `action-label`.

**Verification.**

- **Case (counterexample + sweep)**: enumerate every owner-facing heading,
  lede, notice and explanatory sentence on Polaris, including a fixture with
  meta-narration.
- **Observable**: every string exposes one role; word limits, prohibited terms
  and cardinalities are recoverable in the machine and human outputs.
- **Oracle**: exhaust the owner-visible string population and apply the closed
  role, word, term and cardinality rules; zero violations decides the
  mechanical copy criterion. Cold-open comprehension is judged separately by
  PWB-REQ-021.
- **Oracle independence**: a plain DOM/text extractor with an independent word
  counter and prohibited-term set performs the sweep.
- **Falsifier**: an unclassified/multiply classified string, a limit breach, a
  prohibited term or an extra scope/action instruction.

#### Scenario: Section headings name project concepts

- **WHEN** Polaris renders the project-level entry
- **THEN** its headings name concepts such as purpose, boundaries,
  architecture, V1 scope, capabilities, evidence or gaps
- **AND** no heading describes a document movement or reading stage

```yaml
warrants:
  primary: VIS-3
  doctrine: [VIS-1, VIS-3]
  contracts: []
  policies: [CC-BAR-3, CC-REV-4]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-013 — Proposed work stays subordinate to current project truth

Group: Presentation. Form: **prohibition**.

Polaris SHALL NOT present active or proposed OpenSpec changes as the current
project account. Proposed work SHALL appear only in the affected capability's
detail, with its lifecycle state and current authoritative requirement adjacent.

**Verification.**

- **Case (counterexample + sweep)**: load current and proposed requirements for
  one capability and enumerate every project-level and capability-level claim.
- **Observable**: the project account uses current authority; proposal content
  appears only in capability detail and is visibly distinct.
- **Oracle**: compare all claims to the current/proposed source identities and
  lifecycle states in the machine answer.
- **Oracle independence**: expected current and proposed sets come from the
  OpenSpec artifacts, not Polaris.
- **Falsifier**: proposed content appears as current, replaces current text, or
  dominates the project-level account.

#### Scenario: Proposal is shown only in affected capability detail

- **WHEN** a capability has an active OpenSpec change
- **THEN** the project summary remains based on current authority
- **AND** the capability detail labels and presents the proposal beside current intent

```yaml
warrants:
  primary: VIS-4
  doctrine: [VIS-1, VIS-2, VIS-4]
  contracts: [RFC1-14, RFC1-22, RFC1-25, RFC1-31, RFC7-14, RFC7-26]
  policies: [CC-BAR-5]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-014 — Every narrative claim is bounded, anchored and non-authoritative

Group: Presentation. Form: **invariant**.

- Every owner-visible narrative unit SHALL carry `presentation-artifact` and
  `non-citable` attributes and exactly one claim role: anchored project fact,
  explicitly non-normative framing, or epistemically labeled claim.
- Every anchored claim block SHALL have a typed, revision-bound anchor set
  that covers all its claims, contains no unused anchors and is small enough
  for a reader to identify which anchor supports which claim.
- No project artifact, evidence, snapshot input, work warrant or internal
  relation SHALL cite Polaris as its authority.
- Each anchor SHALL retain the target's captured label, tier and reason and
  SHALL not rewrite that target state on later reads.
- Narrative claim blocks SHALL use a machine type distinct from kernel Claim.
- Personal view state SHALL remain outside the truth model.
- Anchor targets SHALL use the closed classes doctrine, contract, requirement,
  decision, evidence and work with durable target identity; labels, file paths
  and coordinates SHALL never serve as anchor identity.

- **Anchor shape.** Every anchor the machine narrative serves SHALL take one
  shape: its own identity, which begins with the identity of the one block it
  belongs to followed by `#`; its target class and target identity; its
  revision; the claims of that block it supports; the target's captured
  label, tier and reason; and its locator.

- **Anchor resolution count.** The machine narrative SHALL carry an
  `anchorsResolved` pair on each anchored claim block, and one for the whole
  narrative: the number of anchors that resolve, over the number of anchors.
  - An anchor resolves when the machine answer at the same evaluation serves
    exactly one record with an `identity` field of its own whose whole value
    equals the anchor's target identity. A field that refers to another
    record's identity, such as a stamp's or a support's source identity, is a
    reference and not a record's own identity, and an identity composed from
    other fields counts for nothing. An anchor whose target the machine answer
    does not serve, or serves without an identity of its own, does not
    resolve.
  - This resolution runs from an anchor to a record of the machine answer. It
    is not the relation RFC7-3 forbids, under which something resolves to
    Polaris as its authority.
  - Both numbers are counted, never estimated, and the narrative's pair is
    the sum of its blocks' pairs. A count below its total SHALL be served as
    counted, never rounded up, omitted or rendered as a pass. When the machine
    answer at that evaluation serves no record with an identity of its own,
    every pair is Unknown with its reason, never a count.
  - The pair counts resolution and never confers authority. A block whose
    every anchor resolves stays `presentation-artifact` and `non-citable`;
    no field derived from the pair SHALL make a narrative unit citable or
    stand in for an epistemic label. The pair is itself presentation: no
    evidence, snapshot input or status claim SHALL take it as input.
  - An opening carries no anchor set, so it carries no pair and the
    narrative's pair counts nothing for it.
  - The pair is a machine-narrative field, not a project-shape claim, and
    Polaris need not render it.

- **Tree form.** Syzygy-authored framing SHALL read as an abstraction tree
  under CC-REV-8.
  - A group is one of four classes: a project-level category of
    PWB-REQ-010's first reading level, which is a top-level group; a project
    catalog of PWB-REQ-011; an item detail of PWB-REQ-015; or an evidence
    group, which renders the source records and Unknown disclosures of one
    category, catalog or item under PWB-REQ-003 and PWB-REQ-011.
  - Every group SHALL open with one Syzygy-authored opening: one sentence
    that states that group's answer. An item detail's opening precedes its
    `argument` band and belongs to no band.
  - An opening is a lede under PWB-REQ-012 whose one copy role is
    `project-fact`, and a narrative unit of this requirement whose one claim
    role is epistemically labeled claim. Its label marker and its routes to
    its children are separate strings carrying `epistemic-disclosure` and
    `action-label`.
  - An opening SHALL state only what that group's own rendered children
    state, derived from the same evaluation's shared model, and never a claim
    found nowhere beneath it.
  - An opening SHALL carry the weakest label among that group's children, in
    the order Observed, Inferred, Unknown, where a withheld or excluded child
    counts as Unknown. An opening that states fewer than all its children
    SHALL name the children it states as its scope. An Unknown opening mints
    no reason of its own; its routes reach each Unknown child, where that
    child's own reason and resolution route are disclosed.
  - A reader who stops at any opening therefore holds a coarser true account,
    never one more favourable than the group beneath it.
  - The machine narrative SHALL carry each opening with its group, its label
    and the stable identities of the children it summarizes; those
    identities stand in place of an anchor set.
  - Butlers-declared text SHALL stay verbatim in its own leaf. An opening
    above it SHALL NOT paraphrase, condense or stand in for that text; it
    names only which declared text follows. A source identity holding a word
    PWB-REQ-012 bars from a lede is named in the route string, never in the
    opening.
  - An opening SHALL NOT count claims, sources or rows, so PWB-REQ-010's
    opening aggregate stays the only aggregate before the first capability
    catalog, and counts stay available on demand under PWB-REQ-007.
  - Headings, identifiers, the RFC7-13 altitude order, the RFC7-17 authority
    bands and the exact-source route keep their structure.

- **Diagrams.** A relationship among claims the shared model holds SHALL be
  drawn where the independent rendered-design review judges that a diagram
  explains it better than prose.
  - The review record SHALL list every flow, dependency, ordering, boundary
    or placement it judged, with the nodes and edges it expects, whether a
    diagram explains it better and whether it is drawable; a relationship
    judged prose-sufficient needs no diagram.
  - The machine narrative SHALL name the review record a page follows by path
    and SHA-256. A relationship that record does not list owes no diagram.
  - An element is supported when a claim the shared model holds establishes
    it with an Observed or Inferred label. A relationship is drawable only
    when at least one of its edges is supported; a relationship whose only
    claimed edges are Unknown is not drawable.
  - A listed relationship that is not drawable SHALL be disclosed in place at
    the group it affects and SHALL NOT be drawn from prose, labels or
    inference.
  - Every listed element a disclosure or text equivalent names as not drawn
    carries its reason: an Unknown claim's own RFC2-24 reason and resolution
    route, or `missing-declaration` and its resolution route where no claim
    establishes the element.
  - Every drawn node, edge and label SHALL draw exactly one claim that the
    shared model or an anchored narrative block holds, by that claim's stable
    identity, and SHALL carry its Observed, Inferred or Unknown label into the
    render and the text equivalent. An element is drawn Unknown only where a
    claim establishes the element and its state is Unknown; no other element
    is drawn.
  - A drawn diagram SHALL account for its whole listed relationship: every
    node or edge the review record lists and the diagram does not draw SHALL
    be named in the text equivalent as not drawn, and the figure SHALL be
    marked partial.
  - Each diagram SHALL have an adjacent text equivalent naming every node,
    edge, label and marking it draws, reachable without vision or a pointing
    device under PWB-REQ-016. Each drawn tuple SHALL equal its machine claim's
    tuple under PWB-REQ-020, and the diagram's declarative node-and-edge
    source SHALL be recoverable from the machine narrative.
  - A diagram SHALL render as inline static SVG reduced to an allow-list of
    shapes, paths, text and styling, with no script, event-handler attribute,
    animation, `foreignObject`, link, or external or unsafe-scheme reference,
    and SHALL be validated against that allow-list before it reaches a sink.
    Label text SHALL be encoded as SVG text content at both sinks, so
    markup-like text in a label stays inert text.
  - A diagram that fails rendering or validation SHALL NOT be emitted; its
    text equivalent remains and the failure is disclosed in place.
  - Openings and diagrams are narrative units: they carry
    `presentation-artifact` and `non-citable`, count toward PWB-REQ-006's
    final human-output ceiling, and are never authority.

**Verification.**

- **Case (sweep)**: enumerate every narrative unit, claim and anchor, then
  enumerate every citation/reference emitted by the Syzygy and Butlers source
  populations at the evaluated revisions. Repeat after deleting Polaris
  presentation and after injecting personal view state and a later-read target
  mutation. Enumerate every group with its class, opening, label, scope and
  children, and every listed relationship with its drawn and undrawn
  elements; mutate a child's state, a drawn element's support, a listed
  element's presence and each excluded SVG construct in turn. Resolve every
  anchor of the machine narrative against the machine answer at the same
  evaluation, then withhold one resolved target's identity from the machine
  answer and resolve again, and withhold every identity and resolve once
  more.
- **Observable**: claim roles and non-authority attributes are machine-readable;
  every claim has exact/minimal anchors and no downstream authority reference
  targets Polaris. Every anchor's shape and each anchored block's and the
  narrative's `anchorsResolved` pair are machine-readable.
- **Oracle**: independent claim-to-source mapping establishes covering,
  minimality, closed target class, durable identity, exact narrative-vs-kernel
  machine type and captured target state; removing any used anchor fails one
  claim and adding an unused anchor fails surplus; a later-read mutation cannot
  rewrite the captured state; a complete downstream-reference scan has zero
  Polaris authority targets; deletion leaves truth unchanged and injected
  personal state never enters the truth model. Every opening states nothing
  its children do not, carries its weakest child's label and names its scope
  when partial; every drawn element maps to one machine claim with an equal
  tuple; every listed element not drawn is named with its reason; every
  emitted SVG passes the allow-list, and each excluded construct, injected
  alone, keeps that diagram out of both sinks. PWB-REQ-006's sink scan admits
  an emitted SVG only when the independent allow-list scan passes it. Every
  anchor carries every field of the one shape, and its identity begins with
  the identity of the block that serves it followed by `#`. An independent
  resolver that reads only the machine narrative's anchors and the machine
  answer's bytes at the same evaluation, and imports no rendering code,
  reproduces each block's `anchorsResolved` pair and the narrative's pair
  exactly; withholding one resolved target's identity lowers the resolved
  count of exactly the blocks anchored to it, by the number of their anchors
  that name it, and every such block stays non-citable; withholding every
  identity turns every pair Unknown.
- **Oracle independence**: expected source spans and reference targets come
  from captured artifacts, not the rendered claim blocks. Expected groups,
  child sets, opening labels and drawn and undrawn elements come from the
  machine model and the named review record; an independent claim-to-child
  mapping judges each opening's statements; SVG verdicts come from an
  independent allow-list scan, not the renderer. Expected resolution counts
  come from that independent resolver, never from the narrative builder.
- **Falsifier**: an unclassified narrative unit, uncovered claim, surplus or
  ambiguous anchor, missing non-citable attribute, or downstream citation to
  Polaris; an opening that states what no child states, is labeled stronger
  than its weakest child, counts, or stands in for Butlers text; a drawn
  element with no claim; a listed element neither drawn nor disclosed; a
  diagram without its text equivalent; an emitted SVG outside the
  allow-list; an anchor missing a field of the one shape or naming no block
  or another block; an anchored block without an `anchorsResolved` pair, or a
  pair that differs from the independent count, is rounded up, or is a count
  where it should be Unknown; or a narrative unit made citable, or a status
  claim fed, by its pair.

#### Scenario: A project claim is supported without making Polaris authority

- **WHEN** Polaris states one project fact
- **THEN** the fact's bounded claim block identifies its exact source anchor
- **AND** both human and machine forms mark the block non-citable presentation

#### Scenario: A group opens with its answer

- **WHEN** Polaris renders a project category, catalog, item detail or
  evidence group
- **THEN** the group opens with one Syzygy-authored sentence stating its
  answer, derived from that evaluation's model and stating nothing its
  children do not
- **AND** removing everything below any opening leaves a coarser true account

#### Scenario: An opening over an Unknown child is never more favourable

- **WHEN** a group has one Observed child and one Unknown child
- **THEN** its opening carries the Unknown label and, if it states only the
  Observed child, names that child as its scope
- **AND** its route reaches the Unknown child, whose own reason and resolution
  route are disclosed there

#### Scenario: An opening above Butlers text stays outside it

- **WHEN** a group's leaf is Butlers-declared text rendered verbatim
- **THEN** the opening names which declared text follows, and does not
  paraphrase, condense or replace it
- **AND** the leaf's state and route render as their own strings, and the
  verbatim text is byte-identical with and without the opening

#### Scenario: A supported relationship is drawn inertly

- **WHEN** the rendered-design review lists a drawable relationship that a
  diagram explains better than prose
- **THEN** Polaris renders one allow-listed static SVG whose every node, edge
  and label draws one model claim by identity with its epistemic label
- **AND** an adjacent text equivalent and the machine narrative carry the same
  elements and tuples

#### Scenario: A partly supported relationship names what it leaves out

- **WHEN** a drawable listed relationship has an edge no model claim
  establishes
- **THEN** the diagram draws only claimed elements and is marked partial
- **AND** its text equivalent names that edge as not drawn, with
  `missing-declaration` and its resolution route

#### Scenario: A relationship with no supported edge is disclosed, not drawn

- **WHEN** a listed relationship has no edge that an Observed or Inferred
  model claim establishes, including one whose only claimed edges are Unknown
- **THEN** no diagram is drawn for it and its gap is disclosed in place,
  naming each listed edge with its reason
- **AND** no node or edge is invented from prose, labels or inference

#### Scenario: A failed or unsafe diagram emits nothing active

- **WHEN** a diagram fails to render or its SVG falls outside the allow-list
- **THEN** no SVG for that diagram reaches either sink
- **AND** its text equivalent remains and the failure is disclosed in place

#### Scenario: Anchor resolution is counted, never made authority

- **WHEN** the machine narrative serves an anchored block with three anchors,
  two whose target identities the machine answer serves once and one whose
  target it serves without an identity of its own
- **THEN** the block's `anchorsResolved` pair is 2 of 3, and the narrative's
  pair counts those three anchors
- **AND** the block stays `non-citable` presentation, exactly as it would at
  3 of 3

```yaml
warrants:
  primary: RFC7-2
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-3]
  contracts: [RFC7-1, RFC7-2, RFC7-3, RFC7-5, RFC7-9, RFC7-10, RFC7-12, RFC7-29, RFC7-33]
  policies: [CC-BAR-3, CC-REV-3, CC-REV-8, CC-TEST-5]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-031]
```

### Requirement: PWB-REQ-015 — Item detail preserves authority bands and exact intent

Group: Presentation. Form: **invariant**.

- **One detail per item.** Every item in the complete declared `catalog-entry`
  population SHALL have one item-detail reading keyed by that item's stable
  semantic claim identity.

- **Capability matching.** A declared capability matches a catalog item only
  when the capability's own declared key equals that item's declared key,
  compared exactly and without normalization; a catalog row, label, basename
  or similarity never makes the match.
  - A capability matching exactly one item makes that item's detail its deep
    dive, and no second detail or identity SHALL be created for it.
  - A capability matching no item, or more than one, receives no item detail
    and no identity from this requirement and renders no proposal material
    anywhere; it is disclosed as Unknown with the RFC2-24 reason
    `missing-declaration` (no match) or `contradicted-pending-adjudication`
    (several) and that reason's resolution route.

- **Three bands.** Every item detail SHALL contain, in order, an `argument`
  band marked non-normative, a `contract` band, and a `reality` band sourced
  only from the shared model.
  - The argument band SHALL NOT create intent, authority, status or a
    capability identity.

- **Contract band contents.** The contract band SHALL contain only captured
  governing identities and, for a matching declared capability's deep dive,
  the identities of that capability's own baseline-spec requirements and
  scenarios, its current-intent leaf; each reaches its current
  requirement/scenario, governing doctrine or non-goal text verbatim through
  PWB-REQ-011's exact-source route, which is the only place that text is
  encoded; the band embeds no body text of its own.
  - A capability's own leaf is not a captured governing relation and never
    creates, changes or stands in for the relation claim; a draft capability
    has no baseline spec and discloses that absence with its own Unknown
    reason and route.
  - A related source that is excluded, missing, unreadable or whose
    PWB-REQ-011 gate fails, in whichever of its two render modes serves it,
    leaves that text Unknown with that source's own reason and route
    (PWB-REQ-003, PWB-REQ-011); this never changes the relation claim below,
    which asserts the captured declaration and not the body.

- **Relation claim.** Each contract band SHALL carry an item-to-intent
  relation claim whose stable semantic identity is the tuple of the item's
  stable claim identity and the fixed relation role `governing-intent`, at the
  same evaluation.
  - This relation claim is distinct from the item claim and SHALL NOT change
    or borrow the item's epistemic tuple.
  - It belongs to the derived claim class `governing-intent-relation`, whose
    currency treatment PWB-REQ-007 decides as for every class.
  - While the class has no effective currency bound declared, every relation
    claim, whatever its population of captured relations, is Unknown with the
    single primary reason `no-currency-bound-declared`, its exact resolution
    route and the outside-slot disclosure PWB-REQ-007 requires; this
    requirement reports no second primary reason beside it, and
    `missing-declaration` is not reported for a relation claim in that state.

- **Captured relations.** A captured governing relation is a declaration,
  emitted by the extractor assigned to an admitted source, that names one
  catalog item's stable claim identity and one owning requirement, scenario,
  doctrine or non-goal artifact.
  - PWB-REQ-002's nine extraction classes and PWB-REQ-004's closed fact
    population admit no such declaration, so this requirement mints none:
    until a separate owner-scoped change admits a declaration source, no
    relation is captured for any item.
  - Two captured governing relations exclude one another only when an admitted
    declaration names them as mutually exclusive for the same item; class,
    label, basename, similarity, generated prose and a PWB-REQ-004 precedence
    outcome never create or resolve an exclusion, and a requirement and a
    non-goal never exclude one another by class.
  - A declaration naming an identity outside the declared `catalog-entry`
    population is a relation of no item.
  - Declarations naming the same item and the same artifact are one relation,
    and an exclusion naming a relation that is not itself captured excludes
    nothing.

- **Relation results.** Once an effective currency bound applies to the class,
  `no-currency-bound-declared` no longer holds and each item's population of
  captured relations has exactly one result.
  - With none, the relation claim is Unknown with the RFC2-24 reason
    `missing-declaration` and its resolution route.
  - With one or more, no two of which exclude one another, it is Observed over
    that whole set; compatible relations never become separate claims or a
    conflict.
  - With any two that exclude one another, it is Unknown over the whole
    population with `contradicted-pending-adjudication` and the
    owner-adjudication route, however many compatible relations the population
    also holds, and it leaves only by owner adjudication.

- **Inference and recovery.** The band SHALL NOT infer a relation from a
  label, basename, similarity or generated prose.
  - The relation claim's complete PWB-REQ-007 tuple SHALL be recoverable in
    both channels under PWB-REQ-020.

- **Proposals.** Only an item detail for a matching declared capability may
  render active or proposed OpenSpec work.
  - There, draft capabilities SHALL remain unadopted and proposed deltas SHALL
    be adjacent to current text, visibly distinct, non-anchorable and unable
    to grant status; competing proposals SHALL remain separate candidate
    futures.
  - A non-capability item detail SHALL render no proposal material.

- **Identity and storage.** The catalog-to-detail-to-exact-source path SHALL
  preserve the item's stable identity and complete epistemic state at every
  altitude, in both channels, without making a URL, label, path or coordinate
  part of that identity.
  - The default reading mode SHALL be `Base` and include observed reality.
  - Every block SHALL carry exactly one of the three band-class attributes.
  - No reorganized or stored normative copy of doctrine, non-goal, requirement
    or scenario text SHALL exist outside its owning artifact.

**Verification.**

- **Case (sweep)**: enumerate the complete declared `catalog-entry` population
  twice: at an evaluation whose class declares no currency bound, where every
  item's relation claim is Unknown with `no-currency-bound-declared`, and at
  an evaluation that declares the bound with no admitted relation source,
  where every item's relation claim is the absent-relation arm with
  `missing-declaration`; then decide the relation rules over the oracle's
  hard-coded populations (a fixture that never feeds the production model): a
  uniquely mapped current intent, two compatible mappings (a requirement and a
  non-goal), three relations of which two exclude one another and one is
  compatible with both, a requirement-plus-non-goal pair with no declared
  exclusion, and a mapping whose source is excluded or fails its PWB-REQ-011
  gate. Include a draft capability, a non-capability item with a proposal in
  the source population, two incompatible capability proposals, capabilities
  matching zero, one and two items, and a matching capability with and without
  a baseline spec.
- **Observable**: every declared item reaches exactly one item detail; Base
  mode, item and relation identities, their distinct complete epistemic
  states, the relation claim's single primary reason before and after the
  bound applies, band class/order, exact-source reachability of each governing
  identity and of a matching capability's own leaf identities, or the honest
  text absence, and the capability-only proposal lifecycle, non-anchorability
  and separate futures are recoverable in both channels.
- **Oracle**: derive the expected item population and identity/state tuples
  from the shared model; independently derive the fixed-role relation
  identity, declared relation cardinality and declared exclusions, RFC2-24
  reason and route from captured authority and hard-coded populations; derive
  each capability's match by exact key equality; compare current requirement/
  scenario, doctrine and non-goal bytes, as served by the exact-source route,
  to their owning artifacts; compare proposal identities and exclusivity to
  captured capability changes; exhaust detail, band and anchor populations;
  and perform a static-source sweep for normative copies. Exact population,
  separate item/relation tuple equality, exact bytes/order, exactly one class
  per block, one primary reason per relation claim before and after the bound
  and honest relation absence for every unmapped or contradicted item, a
  matching capability's own leaf identities in its contract band, zero body
  text outside the exact-source route, zero non-capability proposal blocks,
  zero stored copies and zero proposal authority decide.
- **Oracle independence**: expected items and tuples come from the shared model,
  while relation cardinality and exclusions, capability keys, RFC2-24 values,
  current/proposed artifacts, declared mappings and exclusivity inputs come from
  captured authority and hard-coded accepted vocabularies, never from Polaris
  or route output.
- **Mutation proof**: independently drop and duplicate an item detail, map an
  item by label alone, drop one member of a compatible relation set, report a
  compatible set as contradicted or as separate claims, report a mixed
  population as Observed over its compatible subset, infer an exclusion from
  class or let a precedence outcome resolve one, assign the item's tuple to
  its absent relation, report `missing-declaration` as the primary reason
  before a bound is declared or report two primary reasons, drop a matching
  capability's own leaf identity or present it as a captured relation, change
  the relation claim when its source is withheld, embed body text in the band
  outside the exact-source route, match a capability by label, create a second
  detail for a capability matching two items or render its proposal, remove or
  alter the relation reason/route, render a proposal in a non-capability
  detail, reorder two bands, assign two classes to one block, substitute
  proposal text for current text, and source a reality fact outside the shared
  model; confirm the oracle fails before restoration and reports the complete
  item and relation denominators each time.
- **Falsifier**: a missing/duplicate item detail, changed item identity or
  epistemic state, relation identity/state collapsed into the item, inferred
  intent mapping, a compatible relation set collapsed to one relation, split
  into claims or reported as contradicted, a mixed population not reported as
  contradicted, an inferred or precedence-resolved exclusion, a relation claim
  changed by a withheld source, band body text outside the exact-source route,
  a capability matched other than by exact key or given a second detail,
  absent or invalid relation reason/route, `missing-declaration` or a second
  primary reason while no bound is declared, a matching capability's contract
  band without its own leaf identities or with that leaf standing in for a
  relation, hidden empty contract band, proposal material in a non-capability
  detail, missing/misordered/multiply-classed band, summarized normative text,
  second reality computation, draft rendered adopted, proposal substituted,
  interleaved, anchored or green, or competing proposals collapsed.

#### Scenario: Catalog item reaches exact current intent or honest absence

- **WHEN** a reader opens a declared catalog item from the catalog
- **THEN** its detail preserves the item's identity and epistemic state and
  separately renders the fixed-role item-to-intent relation claim
- **AND** while the relation claim's class has no effective currency bound, the
  relation claim is Unknown with its single primary reason
  `no-currency-bound-declared` and that reason's route, whatever its population
- **AND** once the bound applies, one or more captured, mutually compatible
  declared relations render one Observed relation claim, each related
  governing identity reaching its verbatim current text through the
  exact-source route
- **AND** once the bound applies, an absent relation, or any two exclusive
  relations, renders the relation claim's own RFC2-24 Unknown reason and route
  without changing the item's tuple or guessing intent
- **AND** an excluded, missing, unreadable or gate-failed related source leaves
  only that text Unknown with its own reason and route
- **AND** a matching declared capability's contract band also reaches its own
  baseline-spec requirement identities and their verbatim text through the same
  route, which stands in for no relation
- **AND** proposal material appears only for a declared capability matching
  exactly one item, where it remains adjacent, distinct, non-anchorable,
  non-status-bearing and separate from competing candidate futures

```yaml
warrants:
  primary: RFC7-17
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-7]
  contracts: [RFC1-14, RFC1-27, RFC2-24, RFC6-14, RFC6-22, RFC7-12, RFC7-13, RFC7-14, RFC7-15, RFC7-17, RFC7-18, RFC7-26, RFC7-27, RFC7-29, RFC7-33]
  policies: [CC-BAR-3, CC-BAR-5, CC-TEST-5, CC-TEST-6]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-016 — Project comprehension works without vision or a pointing device

Group: Evaluation. Form: **invariant**.

Every project distinction and summary-to-source path SHALL be recoverable by
text and operable by keyboard without relying on color, position or layout. A
nonvisual or keyboard-only cold-open walkthrough SHALL run for this material
narrative change, and its record SHALL identify that mode.

- **Distinct accessible names.** On a Polaris page, two interactive elements
  (links, buttons, `summary` disclosures and form controls) whose targets or
  controlled regions differ SHALL have different accessible names, as the
  browser computes them.
  - A link's target is its resolved `href`; a `summary`'s controlled region
    is its `details` element; a button's or form control's is the element
    its `aria-controls` names, or the control itself when it names none.
  - The interactive population is every link with an `href`, button,
    `summary` and form control in the document after load, including those
    inside a closed `details`, and excluding those hidden by the `hidden`
    attribute, `aria-hidden="true"` or a computed `display: none`.
  - An element's visible label is its text content with each whitespace run
    collapsed to one space and the ends trimmed. Where elements of that
    population whose targets differ share one visible label on a page, each
    of their accessible names SHALL begin with that visible label. Where
    such an element's target is an exact-source route response, the words
    after the label SHALL include the repository-relative path the machine
    answer carries for the source that route serves (PWB-REQ-011's machine
    recovery). These two rules bind no other element.
  - Two elements with the same target may share a name.
- **Heading order.** A Polaris page SHALL have exactly one level-1 heading,
  and in document order no heading SHALL be more than one level deeper than
  the heading before it.
  - The heading population is every `h1` to `h6` element, at its own level,
    and every element with `role="heading"`, at its `aria-level`, in the
    document after load, including those inside a closed `details`, and
    excluding those hidden by the `hidden` attribute, `aria-hidden="true"`
    or a computed `display: none`.
  - No heading in that population is exempt, including one Polaris renders
    from Butlers-declared text.
- **Whole-surface population.** The checks in this requirement SHALL run
  over every Polaris page served at one whole-project evaluation, including
  the entry page and each exact-source route response PWB-REQ-011 serves.
  Each check SHALL report the number of pages and, per page, the complete
  interactive and heading population as its denominators. A fixture smaller
  than that population SHALL NOT stand in for it.
  - The pages are the entry page and one exact-source route response for
    each source the machine answer at that evaluation lists, whether that
    response serves the source's body or refuses it. The list comes from the
    machine answer, never from the links the renderer emits.
  - [Unknown] How large these populations are on Butlers' Polaris today,
    and how many names they share: no current figure is quoted here. They
    are measured on a fresh private-daemon capture at a named commit when
    this is implemented.

**Verification.**

- **Case (sweep)**: traverse every disclosure, catalog, capability, anchor and
  exact-source path by keyboard and through the nonvisual representation, then
  perform the complete cold-open prompt set; separately, run the
  distinct-name and heading-order checks over every Polaris page served at a
  whole-project evaluation.
- **Observable**: every distinction has text, focus order reaches every target,
  no pointer-only action exists, and the walkthrough record names its mode; no
  two interactive elements with different targets share an accessible name,
  each element sharing a visible label with a differently targeted one has a
  name that begins with that label and, for an exact-source target, includes
  that source's path, no heading skips a level, there is one level-1 heading,
  and each sweep reports its denominator.
- **Oracle**: compare the complete interactive/path population to keyboard and
  accessibility-tree traces, then apply PWB-REQ-021's prompt oracle.
  Separately, group the interactive elements by computed accessible name and
  compare each group's targets; group them again by visible label and, in
  each group whose targets differ, compare the start of each computed name
  with the label and, for each exact-source target, look for the source's
  path in the words after it; and read heading levels in document order;
  each check's page count must equal the number of pages listed from the
  machine answer at that evaluation, and each per-page denominator the
  population this requirement defines on that page.
- **Oracle independence**: DOM/accessibility-tree enumeration and input events
  come from a browser driver outside the renderer.
  The page list and each expected source path come from the machine answer,
  never from the rendered page.
- **Falsifier**: a color/layout-only distinction, unreachable target, pointer-
  only action, keyboard trap, missing mode flag or failed cold-open path; two
  interactive elements with different targets sharing an accessible name; an
  element sharing a visible label with a differently targeted one whose name
  does not begin with that label or, for an exact-source target, omits that
  source's path; a skipped heading level or a second level-1 heading; or a
  check run over fewer pages, or a smaller population, than the evaluation
  serves.

#### Scenario: Keyboard-only owner reaches exact intent

- **WHEN** the owner performs the material-change walkthrough without a pointing device
- **THEN** every prompt and exact-source path remains operable and understandable
- **AND** the retained run record identifies keyboard-only mode

#### Scenario: Repeated source links are told apart by name

- **WHEN** a Polaris page renders the same visible label on several links,
  each routing to a different source's exact-source route response
- **THEN** each of those links' accessible names begins with that visible
  label and then includes the repository-relative path the machine answer
  carries for the source it routes to
- **AND** no two of them with different targets share an accessible name

#### Scenario: Name and heading checks cover every Polaris page

- **WHEN** the distinct-name and heading-order checks run
- **THEN** they run over every interactive element and heading of every
  Polaris page served at a whole-project evaluation, the pages listed from
  the machine answer, and report the page count and those populations
- **AND** a skipped heading level, a second level-1 heading, a shared name
  across different targets or a shared-label name that does not begin with
  its visible label fails the check

```yaml
warrants:
  primary: RFC7-34
  doctrine: [VIS-1, VIS-3, VIS-7]
  contracts: [RFC7-30, RFC7-31, RFC7-32, RFC7-34]
  policies: [CC-BAR-3, CC-REV-4, CC-TEST-5]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-061]
```

### Requirement: PWB-REQ-020 — Project-wide facts remain identical across human and machine views

Group: Parity. Form: **invariant**.

- **What is compared.** This requirement compares the human surface against
  the *machine answer*: the authenticated project-wide machine response at one
  evaluation.
  - Two closed categories of derived, read-only machine view are served beside
    that answer.
  - Neither category is the machine answer, the recoverability comparison
    below ranges over neither, and a route this specification does not name is
    a member of neither.

- **Derived read-only machine views.** A **derived read-only machine view**
  composes only values already reachable from the machine answer at the same
  evaluation, mints no project fact, writes nothing, is served only to
  machine-credentialed clients in every mount form, and subtracts nothing: the
  complete fact set stays served by the machine answer at that same
  evaluation.
  - Every value such a view serves SHALL be independently verified as
    derivable from the machine answer's own bytes at that evaluation, by a
    checker that imports no rendering code.
  - The members of this category are the Polaris presentation view,
    `GET /api/poc/polaris`, served under the machine-JSON ceiling the
    adapter-registry entry already declares, and the agent briefing view,
    `GET /api/poc/briefing`, served under a byte ceiling of its own.

- **Generated editorial draft view.** A **generated editorial draft view**
  composes only the recorded bytes of one identified generation run over
  sources that run was already admitted to read, mints no project fact, writes
  nothing, sends no source or draft byte outside the observing project, and is
  served only to machine-credentialed clients in every mount form.
  - It carries no project-shape identity, statement, source anchor, coverage
    state, denominator or contradiction, and so contributes to neither
    multiset compared below.
  - The member of this category is the generation draft view,
    `GET /polaris/draft/<runId>`.
  - **Admission.** Every mount form SHALL require the existing machine
    credential and the same observing-project scope before any run record
    access. A loopback, browser-origin or mount location SHALL confer no
    machine access. The member SHALL verify the exact immutable final draft
    bytes against a supported record of the terminal
    `awaiting-rendered-review` result and its authoritative, already-admitted
    source binding. The result, admission binding and artifact SHALL identify
    the same run, observing project, pinned source revision and final artifact
    digest. The member SHALL refuse changed, missing, unsupported or
    legacy-unbound evidence. The immutable run record and exact final draft
    SHALL each conform to a supported closed input version. An unknown or
    newly added field in either input SHALL refuse projection unless a
    supported input version explicitly admits it. An earlier or completed
    generation stage, saved preview HTML or a current worktree SHALL supply
    none of these bindings.
  - **Success fields.** The successful response SHALL be a UTF-8
    `application/json` object with exactly the following members.

    | Member | Sole value or recorded source |
    | --- | --- |
    | `format` | Literal `polaris-recorded-generation-draft/1` |
    | `state` | Literal `editorial-draft` |
    | `runId` | The verified selected opaque run ID, `run-` followed by exactly 32 lower-case hexadecimal digits |
    | `draftSha256` | The verified SHA-256 of the exact final recorded draft artifact bytes, as 64 lower-case hexadecimal digits |
    | `text` | Ordered array of objects with exactly the string members `kind` and `text`, defined below |

    | Row kind | Sole source of its `text` value |
    | --- | --- |
    | `title` | Recorded draft `title` |
    | `introduction` | Recorded draft `introduction.text` |
    | `section-title` | Recorded eligible section `title` |
    | `paragraph` | Recorded eligible section's ordinary `paragraphs[].text` |
    | `child-paragraph` | Recorded immediate child `text` of that ordinary parent paragraph |

    The text array SHALL start with title and introduction. It SHALL then
    visit eligible sections in recorded order, emitting each heading, each
    ordinary paragraph in order and its immediate children in order directly
    after that parent. It SHALL copy each selected string verbatim as decoded
    JSON text. Only a section with a valid `produced` disposition qualifies.
    A section with a valid `omitted` or `unresolved` disposition supplies
    no heading, body, reference or reason. Invalid or unavailable
    disposition, an unsupported draft record or no produced section SHALL
    refuse the entire projection. Diagrams, deep dives, subsections, rich
    elements and unresolved sidecars supply no rows.
  - **Source relationship and screening.** The title and headings SHALL come
    from the verified draft. Each selected paragraph, including the
    introduction and immediate children, SHALL have recorded source references
    that each resolve uniquely within that run's preadmitted source set.
    Forbidden, unresolved, ambiguous, cross-run, unclassified or withheld
    dependencies, and a selected paragraph with a retained unresolved
    quotation finding, SHALL refuse the projection. Verification SHALL use
    only the bound recorded evidence and the applicable existing screening
    policy. The member SHALL open no source object, reconstruct no exact-source
    anchor and separately include no source excerpt bytes. Outside the
    declared editorial strings and two run/artifact identities, it SHALL
    expose no identifier, source path, anchor, link, quotation carrier,
    HTML, provider receipt, budget or raw record data. It SHALL preserve
    selected strings as inert JSON text without interpreting them as markup,
    a link, an anchor or a file selector.
    Before sending any draft body, the member SHALL establish the exact
    applicable policy binding and apply the existing SEC-5 boundary to the
    selected text and complete composed response, failing closed with no
    detector or classification change. The member SHALL make no write or
    provider call.
  - **Editorial response ceiling and refusal.** For this member alone, the
    exact observer registry entry's resource envelope SHALL include the
    project-specific `POLARIS-BUTLERS-RECORDED-GENERATION-DRAFT-EXTENSION-v1.json`
    in the governed adapter registry. The extension SHALL bind the exact
    canonical base registry bytes and observer, observing project and
    observed repository, this versioned specification
    (`pwb-recorded-generation-draft-amendment-v1.0`) and the exact existing
    screening policy. The extension and specification SHALL be adopted
    together. The extension SHALL contribute only
    `maxGenerationDraftResponseBytes`, with value 65,536 bytes inclusive,
    measured on the final encoded UTF-8 JSON body before sending it. It
    SHALL add no observation or screening authority and SHALL override no
    base registry field or evaluation ceiling. For PWB-REQ-005 admission
    and existing responses the original whole-file registry authority SHALL
    still be verified over its canonical bytes. Missing, invalid, mismatched
    or unadopted extension binding makes this member unservable.
    After machine admission, a failed registry, record, source-admission
    or screening check SHALL return HTTP 503 with exactly the following JSON
    object.

    ```json
    {"format":"polaris-recorded-generation-draft-refusal/1","served":"nothing","reason":"draft-record-unavailable"}
    ```

    For an otherwise eligible final body beyond the ceiling, the member
    SHALL instead return HTTP 503 with exactly the following JSON object.

    ```json
    {"format":"polaris-recorded-generation-draft-refusal/1","served":"nothing","reason":"draft-response-limit-breached"}
    ```

    Both responses SHALL be bounded UTF-8 `application/json`. The member SHALL
    send no partial draft, source bytes, error details, private metadata,
    evaluation identity or project-shape population in either refusal.
    Success and refusal SHALL contribute no evaluation response event,
    parity fact or readiness change. The member has no human or HTML form.

- **Membership.** A member served under a byte ceiling of its own SHALL NOT be
  served before the adapter-registry entry's resource envelope declares that
  ceiling.
  - A route enters either category only by a later amendment to this
    specification naming it as a member.
  - A route in neither category is neither admitted nor forbidden by this
    requirement.

- **Recoverability.** Every project-shape identity, statement, source anchor,
  coverage state, denominator, contradiction, body-read authority state and
  walkthrough-judgment state or disclosure Polaris presents SHALL be
  recoverable from the same evaluation in the machine answer, preserving
  multiplicity and exact provenance state.

**Verification.**

- **Case (sweep)**: enumerate every project-shape parity marker on Polaris and
  every corresponding machine-answer fact at one evaluation, including every
  PWB-REQ-005 authority state and PWB-REQ-022 judgment state and disclosure.
- **Observable**: both populations contain equivalent multisets.
- **Oracle**: an independent order-insensitive, multiplicity-preserving
  comparator reports both denominators and zero differences.
- **Oracle independence**: the comparator extracts each channel separately and
  imports no production vocabulary or rendering code.
- **Mutation proof**: for each fact, authority-state, judgment-state and
  disclosure marker class, independently inject a missing, duplicated,
  changed, collapsed and wrong-evaluation marker and confirm the comparator
  fails before restoration; report both channel denominators for every run.
- **Falsifier**: one fact, authority state, judgment state or disclosure is
  missing, duplicated, changed, collapsed or associated with a different
  evaluation in either channel.

- **Editorial member check**: use an invented immutable draft and an
  independent literal oracle for its field and ordered text matrix. Vary
  authentication per mount and observing scope before any record lookup.
  Independently vary terminal binding, disposition, source reference,
  quotation finding and screening eligibility. Add an unknown field to
  each selected input in turn with its exact updated digest and require
  refusal of every unsupported input version. Inspect the exact refusal
  objects and census source opens, writes and provider calls.
- **Editorial limit check**: use complete eligible JSON at 65,536 and
  65,537 UTF-8 bytes, including multibyte text. The first body serves in full
  and the second receives only the fixed overflow refusal. Vary the exact
  registry binding separately. Changing only the draft SHALL leave both
  project-fact denominators unchanged, while mutating an evaluation fact
  SHALL expose the parity mismatch.

#### Scenario: Complete model has wire parity

- **WHEN** Polaris renders a project-wide evaluation
- **THEN** the complete human fact multiset equals the machine fact multiset
- **AND** the check reports both denominators, including the authorization and
  judgment provenance markers

```yaml
warrants:
  primary: RFC6-22
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-1, SEC-2, SEC-5]
  contracts: ["RFC3-16(c)", RFC6-13, RFC6-14, RFC6-15, RFC6-21, RFC6-22, RFC6-23, RFC7-1, RFC7-18, RFC7-33]
  policies: [CC-TEST-5]
  decisions: [POLARIS-DIR-2026-08-31, PWB-STATE1-AMENDMENT-DIR-2026-09-02]
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-020]
```

### Requirement: PWB-REQ-021 — POC success includes whole-project cold-open comprehension

Group: Evaluation. Form: **event-response**.

- **Mandatory prompts.** WHEN the owner performs a cold-open Polaris
  walkthrough with no repository or authoring context, the complete RFC7-30
  prompt set SHALL remain mandatory.
  - In addition, POC success SHALL require the reader to explain Butlers'
    major architecture and capability groups and its V1 success criteria.
  - The retained answer SHALL include why Butlers exists, what it promises and
    refuses, where exact requirements live, one current Unknown or
    contradiction with its source, and for one chosen fact how strongly
    Polaris claims to know it and what would make that claim stronger.

- **Nine answers.** The retained PWB-REQ-021 answer population SHALL contain
  exactly one non-empty entry for each of these nine identities: `why`,
  `promises`, `refusals-and-rule`, `capabilities-and-fit`,
  `exact-requirement`, `unknown-or-contradiction`, `claim-strength`,
  `architecture-and-groups`, and `v1-success`.
  - The record SHALL bind those answers to one exact surface version and
    evaluation identity and retain every path used to answer them.

- **Readiness.** Readiness SHALL be false for a missing, empty, duplicate or
  unrecognized answer identity; an unresolved source anchor; a
  surface/evaluation mismatch; any path outside Polaris or its same-evaluation
  exact-source route; any PWB-REQ-006 resource breach; or an answer whose
  cited current Butlers authority cannot be resolved.
  - Readiness and the nine answers SHALL be machine-readable and owner-visible
    but SHALL remain execution facts, never a verdict or proof of
    comprehension.
  - The implementation SHALL NOT score or decide the semantic correctness of
    the owner's own-words answers.
  - That comparison informs only the separate human owner judgment and
    rationale.

- **Relation to PWB-REQ-022.** These readiness cases belong only to
  PWB-REQ-021.
  - They SHALL NOT be added to, substituted for or treated as invalid arms in
    PWB-REQ-022's owner-act and record-validity population; a structurally
    lawful run can be not ready, and a valid owner act can lawfully retain a
    negative judgment about it.

**Verification.**

- **Case (closed answer/readiness sweep)**: an owner reads only Polaris at a
  named evaluation and answers the nine identities in their own words; then
  independently inject each missing, empty, duplicate, unrecognized,
  unresolved-anchor, wrong-surface, wrong-evaluation, non-Polaris-path,
  resource-breach and authority-unavailable readiness arm.
- **Observable**: a retained walkthrough execution record contains only the
  answers, paths, surface/evaluation identity and nonvisual/keyboard flag. A
  separate owner-judgment decision records verdict, rationale and judging party
  and references that execution record.
- **Oracle**: a human reviewer compares each answer to its authoritative
  Butlers artifact for the later owner judgment; the machine oracle separately
  exhausts the exact nine identities and every readiness arm, and independently
  assert that the PWB-REQ-022 denominator remains 84 present-invalid plus 2
  absent cases; every prompt answered without a confident surface-caused error
  and no readiness arm present decides.
- **Oracle independence**: answer checking uses Butlers artifacts; the owner,
  not the implementation, supplies the judgment.
- **Falsifier**: the reader cannot explain Butlers as a whole, confidently
  answers incorrectly because of Polaris, cannot reach exact intent, cannot
  identify a visible Unknown or contradiction, readiness accepts a malformed
  or off-surface answer population, or an answer-readiness case changes
  PWB-REQ-022's closed act-validity denominator.

#### Scenario: Whole-project walkthrough passes

- **WHEN** the owner completes a cold-open walkthrough at evaluation E
- **THEN** every project-comprehension prompt is answered from Polaris alone
- **AND** the retained record resolves each answer to current Butlers authority

#### Scenario: Lawful run can remain not ready

- **WHEN** a structurally lawful run record lacks one of the nine answers or
  includes a non-Polaris traversal
- **THEN** PWB-REQ-021 readiness is false and the exact reason remains visible
- **AND** the condition does not mint `verdict-unlawful` or add an invalid case
  to PWB-REQ-022

```yaml
warrants:
  primary: RFC7-30
  doctrine: [VIS-1, VIS-2, VIS-3]
  contracts: [RFC7-25, RFC7-30, RFC7-31]
  policies: [CC-REV-4]
  decisions: [POLARIS-DIR-2026-08-31]
  topology: []
  parent_requirements: []
```

### Requirement: PWB-REQ-022 — Absent or unlawful owner judgment never becomes success

Group: Evaluation. Form: **prohibition**.

- **Success criterion.** The POC SHALL NOT render the project-wide Polaris
  evaluation successful unless a retained walkthrough execution record in
  `.syzygy/governance/records/` and a separate owner judgment in
  `.syzygy/governance/decisions/` both bind the exact walkthrough-record
  identity, surface version and evaluation identity.
  - The run record SHALL name the surface version, evaluation identity,
    nonvisual/keyboard-only mode and traversed paths.
  - The judgment SHALL name the verdict, rationale, judging party and exact
    run record, and SHALL carry an effective human owner act under RFC3-16(a)
    satisfying RFC3-16(b).
  - The act SHALL be accepted in state (1),
    `owner-adopted (bootstrap, uncorrelated)`, or state (2),
    `Syzygy-verified`.

- **Act state.** Every human and machine rendering of the criterion SHALL
  expose the exact act state.
  - Only state (2) MAY be called independently verified.
  - State (1) SHALL render exactly:
    `Owner-trusted only; same-tree forgeable from Syzygy's perspective. Digest detects drift, not authorship or attendance.`
  - State (1) SHALL require explicit human selection and explicit A1
    audit-record absence.
  - Failed, unavailable or indeterminate state-(2) correlation SHALL be
    invalid and SHALL NOT downgrade to state (1).

- **Evaluation inputs.** The execution-record identity, judgment artifact
  identity and digest, act-record identity, act type and scope, provenance
  state, and A1 audit-record identity or explicit absence SHALL be evaluation
  inputs.

- **Closed case population.** The closed judgment-case population SHALL
  contain exactly 84 present-invalid cases plus 2 absent cases.
  - “Malformed” and “wrong but present” have the same meanings as in
    PWB-REQ-005.

- **Readiness fields.** PWB-REQ-021's nine answer identities, answer
  completeness, source resolution, Polaris-only traversal and
  semantic-readiness result SHALL NOT be act-validity fields here and SHALL
  NOT change this closed population.
  - They may support the owner's verdict and rationale, but a not-ready answer
    set does not by itself make an otherwise lawful run record, judgment
    artifact or owner act unlawful.

| Case group | Required independent cases | Count |
|---|---|---:|
| RFC3-16(b), association, provenance-state input, false-substitute, lifecycle, state-mechanics and state-(1)-record cases | Apply PWB-REQ-005's exact 55-case common population to the judgment act, including separate another-human/non-human owner cases, complete act-record identity and provenance-state cases, exact state-(1) owner phrase and recording context, stable artifact identity, instant, supersession target and A1 identity. | 55 |
| Run-record fields | For each of run-record identity, surface version, evaluation identity, nonvisual/keyboard-only mode and traversed paths: missing, malformed and wrong but present. | 15 |
| Judgment fields | For each of verdict, rationale, judging party and exact run-record reference: missing, malformed and wrong but present. | 12 |
| Governance homes | Run record outside `.syzygy/governance/records/`; judgment outside `.syzygy/governance/decisions/`. | 2 |
| **Present-invalid total** | **Every present invalid case above.** | **84** |
| Absent cases | No run record; no judgment. | 2 |

- **Outcomes.** Either absent case SHALL render Unknown, never met, without
  inventing a verdict.
  - Any of the 84 present-invalid cases SHALL record `verdict-unlawful`,
    render Unknown-never-met and mint or retain the RFC3-16(a) contradiction.
  - The owner act warrants honoring the judgment; neither the act, its digest,
    its correlation nor the run record is evidence that comprehension
    succeeded.
  - The verdict remains recorded human judgment, never Observed and never a
    score.
  - Tests, code, an agent report or page availability SHALL NOT substitute.
  - Later correlation SHALL NOT rewrite the provenance under which an earlier
    judgment took effect.

**Verification.**

- **Case (state and invalid-arm sweep)**: exercise valid state (1), valid state
  (2), all 84 present-invalid cases, both absent cases and later correlation of
  a prior state-(1) judgment; report the valid, present-invalid and absent
  denominators separately.
- **Observable**: absence yields Unknown-never-met without a fabricated
  verdict; a present invalid judgment records exact `verdict-unlawful`; valid
  state-(1) and state-(2) judgments may carry the owner's verdict with exact
  state; the state-(1) disclosure is identical in the human surface, machine
  answer; later correlation preserves the earlier state history.
- **Oracle**: compare controlled run, judgment and act fixtures to a hard-coded
  expected table outside the surface and provenance validator, including every
  field, record identity, state, disclosure and `verdict-unlawful` value.
- **Oracle independence**: the expected table and fixtures do not import the
  production validator or state vocabulary; for state (1), the oracle checks
  record semantics and disclosure without claiming to prove human attendance.
- **Mutation proof**: for each of the 84 present-invalid cases, temporarily
  mutate the implementation to carry the owner verdict or render success and
  confirm the independent test fails before restoration. Mutate each absent
  case to fabricate a verdict, then mutate exact state, disclosure,
  failed-state-(2) no-fallback and prior-evaluation history one predicate at a
  time; every mutation SHALL fail before restoration and retain evidence.
- **Falsifier**: an absent or invalid pair renders successful; valid state (1)
  is rejected; a state is hidden or state (1) called verified; absence
  fabricates a verdict; failed state (2) downgrades; implementation, tests,
  reports or availability substitute for judgment; an act or run record is
  presented as success evidence; or historical provenance is rewritten.

#### Scenario: Missing judgment remains Unknown

- **WHEN** no lawful owner judgment exists for the exact walkthrough record
- **THEN** the POC reports the Polaris evaluation criterion as Unknown
- **AND** it does not substitute implementation or test evidence for judgment

#### Scenario: Lawful state-(1) judgment is honored with the trust gap visible

- **WHEN** the exact walkthrough pair carries a valid state-(1) owner judgment
- **THEN** the POC may carry the owner's recorded verdict
- **AND** both surfaces expose the state as owner-adopted with the exact
  same-tree-forgeability disclosure

#### Scenario: Lawful state-(2) judgment is independently verified

- **WHEN** the exact walkthrough pair carries a valid state-(2) owner judgment
- **THEN** the POC may carry the owner's recorded verdict
- **AND** both surfaces expose the state as Syzygy-verified

#### Scenario: Invalid claimed state-(2) judgment stays unlawful

- **WHEN** the judgment claims state (2) and its A1 correlation fails
- **THEN** the POC records `verdict-unlawful` and Unknown-never-met
- **AND** the judgment does not downgrade to state (1)

#### Scenario: Later correlation preserves prior judgment history

- **WHEN** a later evaluation correlates a judgment previously honored in
  state (1)
- **THEN** the later evaluation may render that judgment in state (2)
- **AND** the earlier evaluation remains recorded as state (1)

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-4]
  contracts: [RFC2-1, RFC3-15, RFC3-16, "RFC3-16(a)", "RFC3-16(b)", "RFC3-16(c)", RFC7-31]
  policies: [CC-BAR-4, CC-TEST-2]
  decisions: [POLARIS-DIR-2026-08-31, PWB-STATE1-AMENDMENT-DIR-2026-09-02]
  topology: []
  parent_requirements: []
```
