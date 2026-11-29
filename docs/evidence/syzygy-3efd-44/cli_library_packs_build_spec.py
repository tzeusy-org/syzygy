#!/usr/bin/env python3
"""Build, over state figure errata 2.68 (first drafted over claim-ledger equality 2.83, rebuilt when top-unit coverage 2.84 landed first and again when errata 2.68 landed over it), the MODIFIED REQ-polaris-generation-034 in which two more shape packs, for command-line
tools and for libraries, each carry a page plan, selected by two new trait rules (syzygy-3efd.44, pursuit 2026-11-21 Q9 S2).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: cli_library_packs_build_spec.py <worktree> <out>.

1. Three paragraphs right after the predecessor's shape-pack paragraph that begins "The brief SHALL carry the reader standards with
   RS-11's dimension bullets" (design.md D1 to D5): the second pack format and the two packs, byte for byte; the two trait rules; and
   the page plan's composition, where it goes in the composed text, and what the brief record and check's structure record gain.
2. Six scenarios right after the scenario "Pack selection recorded and deterministic" (design.md D6).
3. In place, for review R-PACKS-SPEC-1 (design.md, "Review"): the two 2.4 sentences that said "This version" name version 2.4,
   version 1's equality names the page plan, and the Case, Observable, Oracle and Falsifier lines cover the new behaviour.
"""
import pathlib
import sys

V = '2.69'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-state-figures-errata/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier state figure errata'
PRED_VERSION = '2.68'
PRED_NAME = 'state figure errata'
ANCHOR = "The brief SHALL carry the reader standards with RS-11's dimension bullets"
SCENARIO_ANCHOR = '#### Scenario: Pack selection recorded and deterministic'
NEXT_SCENARIO = '#### Scenario: Code-read thesis marked'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier CLI and library packs: a page plan for a command-line tool and for a library'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. Two more shape packs ship, `cli@1` for a command-line tool and "
            "`library@1` for a library, each selected by a new trait rule over the pinned tree's paths (`cli-entry` and "
            "`library-entry`, version 1) and each carrying, besides its technology dimensions, a page plan: the pages or "
            "sections it suggests for a repository of its shape. A second pack format adds the page plan; the default and "
            "server packs keep the first and every byte. Packs compose their page plans as they compose dimensions, so a "
            "topic two packs suggest appears once; a composed plan reaches the brief inside the composed reader standards. "
            "The brief record and check's structure record name the two traits. Every other sentence and scenario of the "
            "predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at


def q(*bullet: str) -> str:
    """A bullet's lines as the spec quotes them: each between backticks, joined by `, `."""
    return ', '.join(f'`{line}`' for line in bullet)


CLI = {
    'command-line': ('  - The command line: the commands and subcommands, their flags and',
                     '    arguments, what each reads and writes (files, standard input and',
                     '    output), its exit codes, and which of these are stable.'),
    'configuration': ('  - Configuration: configuration files, environment variables and their',
                      '    defaults, and which one overrides which.'),
    'first-run': ('  - A first run: installing the tool, then one command from start to',
                  '    finish, with what it prints.'),
    'commands': ('  - The commands, grouped by the task each serves, never one section per',
                 '    flag.'),
    'arguments-to-output': ("  - From arguments to output: how one command's arguments travel through",
                            '    the code to what it writes.'),
}
LIBRARY = {
    'public-api': ('  - Public API: the modules, types and functions it exports, which of them',
                   '    are stable, and how its version number signals a breaking change.'),
    'embedding': ('  - Embedding: what a program using it must set up or provide, and what it',
                  '    does on its own (threads, input and output, global state).'),
    'first-use': ('  - A first use: installing the library, then one call from start to',
                  '    finish, with what it returns.'),
    'concepts': ('  - The core concepts: the types a caller works with and how they relate,',
                 '    before any one function.'),
    'extension-points': ('  - Extension points: where a caller plugs in its own code, and what each',
                         '    one promises.'),
}
PLAN_HEAD = ('- **A page plan for this shape.** The shape packs suggest these pages or',
             '  sections, in this order, where the sources support them; leave out any the',
             '  sources cannot support. Advice, not counted.')
for bullet in [*CLI.values(), *LIBRARY.values()]:
    assert bullet[0].startswith('  - ') and all(line.startswith('    ') and line[4] != ' ' for line in bullet[1:]), bullet
    assert all(len(line) <= 78 for line in bullet), bullet


def amend(anchor: str, new: str) -> None:
    """Replace `anchor` by `new` in the one requirement line that holds it; the anchor occurs exactly once in the whole text."""
    hits = [k for k, line in enumerate(lines) if anchor in line]
    assert len(hits) == 1 and lines[hits[0]].count(anchor) == 1, (anchor, hits)
    lines[hits[0]] = lines[hits[0]].replace(anchor, new)


# Findings 4 and 5 of R-PACKS-SPEC-1: the carried 2.4 sentences say which version they speak of, and version 1's equality names the plan.
amend('This version ships two packs.', 'Version 2.4 ships two packs.')
amend('This version adds one trait rule,', 'Version 2.4 adds one trait rule,')
amend('as they do for the selection `default@1`, `server@1`, the carried',
      'and no page plan is composed, as for the selection `default@1`, `server@1`, the carried')
# Finding 3: the validation lines cover format 2, the page plan, both traits and the record members.
amend('a digest the recomposition does not give, and the mode.',
      'a digest the recomposition does not give, and the mode. With the CLI and library packs, vary each `cli-entry` and '
      '`library-entry` path form (a `main.rs` in `src`, a `.rs` file in `src/bin`, a `main.rs` one directory below '
      '`src/bin`, a `__main__.py`, a top-level `main.go`, a `main.go` one directory below `cmd`, a `lib.rs` in `src` and '
      'the `__init__.py` of a package directly in `src`) against each exclusion ground and a near miss (a `main.rs` '
      'outside `src`, a top-level package\'s `__init__.py`, an `__init__.py` in `src` itself), the selections with '
      '`cli@1`, `library@1`, both, and each beside `server@1`, a pack of each format with a member missing, added or out '
      'of order, and a brief record naming `cli@1` or `library@1` whose recomposed digest differs.')
amend("the structure record's `traits.serverEntry`;",
      "the structure record's `traits.serverEntry`, `traits.cliEntry` and `traits.libraryEntry` and its `rules`; each "
      "shipped pack's bytes and a malformed pack's refusal;")
amend('its reader-standards section and heading,',
      "its reader-standards section and heading, the page plan in its Structure section and the plan's place,")
amend("the default pack's composed lines fixed in the fixture as literals;",
      "the default pack's composed lines fixed in the fixture as literals; for the CLI and library packs, each fixture "
      "tree's matching paths listed by hand from these rules, and each selection's composed dimensions and page plan "
      "fixed in the fixture as literals written from this text's lines, never from the pack files;")
amend('falls back to version 1 when recomposition fails; a provider-mode byte changes.',
      'falls back to version 1 when recomposition fails; a provider-mode byte changes. A path an exclusion ground sets '
      'apart, or a near miss, makes `cli-entry` or `library-entry` hold; a selection with `cli@1` or `library@1` loses '
      'the default `interfaces`, or beside `server@1` a server dimension; a composed plan repeats an `id`, takes an '
      'entry from a pack of format 1, is placed anywhere but immediately before `- Source: REQ-002; REQ-004.`, or is '
      'inserted for a selection that composes no entry; a selection whose plan holds an entry carries version 1\'s '
      'bytes, heading or digest; a pack whose members are not its format\'s, in order, is accepted; a brief record or '
      'structure record lacks `cliEntry` or `libraryEntry`, or lists the three trait rules in another order.')

PACKS = (
    f'From version {V} this Syzygy ships four shape packs. A pack may also be of format `polaris-dossier-shape-pack/2`, a '
    'pack of format `polaris-dossier-shape-pack/1` in every respect but its `format` string and one member: after '
    '`dimensions` it carries `pagePlan`, a list of at least one `{"id", "order", "lines"}`, each entry\'s `id` unique in '
    'its pack, its `order` a positive integer and its `lines` one bullet in the form a dimension\'s lines take. A '
    'page-plan entry is a page or a section the pack suggests for a repository of its shape; it is advice to the '
    'authoring session, and check tests no draft against it. `default@1` and `server@1` keep format '
    '`polaris-dossier-shape-pack/1` and every byte. `cli`, version 1, of format `polaris-dossier-shape-pack/2`, is '
    'selected by the trait `cli-entry`; it keeps the default `interfaces` and adds the dimensions `command-line` '
    f'(order 61), the lines {q(*CLI["command-line"])}, and `configuration` (65), the lines {q(*CLI["configuration"])}; '
    f'its page plan is `first-run` (10), the lines {q(*CLI["first-run"])}, `commands` (20), the lines '
    f'{q(*CLI["commands"])}, and `arguments-to-output` (30), the lines {q(*CLI["arguments-to-output"])}. `library`, '
    'version 1, of format `polaris-dossier-shape-pack/2`, is selected by the trait `library-entry`; it keeps the default '
    f'`interfaces` and adds the dimensions `public-api` (62), the lines {q(*LIBRARY["public-api"])}, and `embedding` '
    f'(66), the lines {q(*LIBRARY["embedding"])}; its page plan is `first-use` (15), the lines '
    f'{q(*LIBRARY["first-use"])}, `concepts` (25), the lines {q(*LIBRARY["concepts"])}, and `extension-points` (35), '
    f'the lines {q(*LIBRARY["extension-points"])}. Neither pack replaces a dimension or carries a server-only one, so '
    'beside `server@1` every server dimension and the default `interfaces` survive.')

TRAITS = (
    f'From version {V} the trait profile has three trait rules. `cli-entry`, version 1, matches a blob path that neither '
    'the vendored-path nor the generated-path rule sets apart, that the tests-path rule does not match and that has no '
    'directory segment `example`, `examples`, `sample`, `samples`, `demo` or `demos` (the paths `server-entry` reads), and '
    'that is one of: a file named `main.rs` whose parent directory is named `src`; a file whose name ends in `.rs` and '
    'whose parent directory is named `bin` and lies directly inside a directory named `src`; a file named `main.rs` whose '
    'parent directory lies directly inside a directory named `bin` that lies directly inside a directory named `src`; a '
    'file named `__main__.py`; a file named `main.go` at the top level of the tree; or a file named `main.go` whose parent '
    'directory lies directly inside a directory named `cmd`. `library-entry`, version 1, matches such a path that is a '
    'file named `lib.rs` whose parent directory is named `src`, or a file named `__init__.py` whose parent directory lies '
    'directly inside a directory named `src`. Every name is compared exactly, and no other path matches: a `main.rs` '
    'outside `src`, the `__init__.py` of a package outside a `src` directory and an `__init__.py` in `src` itself do not. '
    'Each trait holds when at least one path matches, and a path a secret detector matches, or under one it matches, is '
    'left out as for `server-entry`. Each rule states that the tree has a program entry or a library entry by these '
    'names, never that the project is a command-line tool or a library: a service\'s own program entry holds '
    '`cli-entry`, and is asked about its command line beside its other interfaces. Selection is as before, the default '
    'pack and then every pack whose trait holds in identity code-unit order, so a tree where all three hold selects '
    '`default@1`, `cli@1`, `library@1` and `server@1`, in that order.')

PLAN = (
    'The page plan SHALL compose as the dimensions do: starting from no entry, each selected pack is applied in selection '
    'order, a pack of format `polaris-dossier-shape-pack/1` contributing no entry, an entry replacing one of the same `id` '
    'from an earlier pack and any other being added, and the composed entries are ordered by `order`, then by `id`; so a '
    'topic two packs suggest under one identity appears once, in the later pack\'s words. `cli@1` and `library@1` share '
    'no identity, so a tree with both entries is suggested both a first run and a first use. Where the composed plan '
    'holds at least one entry, the composed standards text also carries, immediately before the line '
    f'`- Source: REQ-002; REQ-004.` that ends its Structure section, the three lines {q(*PLAN_HEAD)}, then the composed '
    'entries\' lines in order; where it holds none, nothing is inserted. A selection whose composed plan holds an entry '
    'therefore never gives `polaris-reader-standards-v1`\'s text: it gives a composed text, with its version-line '
    'suffix, heading, digest, sentence and `readerStandards` as the paragraphs above state, and the rendered-design packet '
    'recomposes it, page plan included, from the packs the brief record names. The brief record\'s `shapePacks.traits`, '
    'where derived, SHALL carry after `serverEntry` the members `cliEntry` and `libraryEntry`, each `{"rule", '
    '"ruleVersion", "holds", "paths", "pathsNotListed"}` in `serverEntry`\'s form with `rule` `cli-entry` and '
    '`library-entry`; `because` is `trait cli-entry holds` for `cli@1` and `trait library-entry holds` for `library@1`. '
    'Check\'s structure record SHALL carry after `traits.serverEntry` the members `traits.cliEntry` and '
    '`traits.libraryEntry`, `{"rule": "cli-entry@1", "holds", "listed", "notListed"}` and `{"rule": "library-entry@1", '
    '…}` in the same form, and `cli-entry@1` and `library-entry@1`, in that order, right after `server-entry@1` among its '
    '`rules`. This version changes neither the draft schema, nor the brief\'s version, nor the brief record\'s format, as '
    'version 2.4 changed neither: a composed text is identified by its heading\'s pack identities and digest. A brief for '
    'a tree where neither trait holds keeps its bytes; only its record and check\'s structure record gain the members '
    'above. Shape packs still reach only the operator-agent brief and design packet: the provider mode is unchanged.')

lines[at[0] + 1:at[0] + 1] = ['', PACKS, '', TRAITS, '', PLAN]

s = [k for k, line in enumerate(lines) if line == SCENARIO_ANCHOR]
n = [k for k, line in enumerate(lines) if line == NEXT_SCENARIO]
assert len(s) == 1 and len(n) == 1 and n[0] > s[0], (s, n)
assert lines[n[0] - 1] == '', 'a blank line precedes the next scenario'


def plan_lines(*bullets: tuple) -> str:
    return q(*PLAN_HEAD, *[line for bullet in bullets for line in bullet])


SCENARIOS = [
    '#### Scenario: A command-line tool gets its pack and page plan',
    '',
    '- **WHEN** an operator-agent run\'s pinned tree is a Rust crate holding `Cargo.toml`, `README.md`, `src/main.rs`, '
    '`src/args.rs`, `src/search.rs` and `tests/cli_test.rs`',
    '- **THEN** the brief record\'s `shapePacks` selects `default@1` and then `cli@1`, `cliEntry.holds` is true with the one '
    'path `src/main.rs`, and `serverEntry.holds` and `libraryEntry.holds` are false',
    '- **AND** the brief carries the composed standards whose RS-11 dimensions are `default@1`\'s with `command-line` and '
    '`configuration` after `interfaces`, and whose Structure section carries, before its source line, the lines '
    f'{plan_lines(CLI["first-run"], CLI["commands"], CLI["arguments-to-output"])}',
    '- **AND** the brief carries none of the strings `Networking:`, `Public API:` and `A first use:`',
    '',
    '#### Scenario: A library gets its pack and page plan',
    '',
    '- **WHEN** the pinned tree is a Python library holding `pyproject.toml`, `README.md`, a package directory '
    '`src/routekit` with the files `__init__.py`, `app.py` and `routing.py`, a directory `tests` with `conftest.py` and '
    '`test_app.py`, and a directory `docs` with `conf.py`',
    '- **THEN** `default@1` and then `library@1` are selected, `libraryEntry.holds` is true and its `paths` name one path, '
    'the package\'s `__init__.py`, and `cliEntry.holds` and `serverEntry.holds` are false',
    '- **AND** the composed dimensions are `default@1`\'s with `public-api` and `embedding` added after `interfaces`, and '
    'the Structure section carries the lines '
    f'{plan_lines(LIBRARY["first-use"], LIBRARY["concepts"], LIBRARY["extension-points"])}',
    '- **AND** the brief carries none of the strings `Networking:`, `The command line:` and `A first run:`',
    '',
    '#### Scenario: Two packs compose one page plan with no repeated topic',
    '',
    '- **WHEN** the pinned tree holds `Cargo.toml`, `src/main.rs` and `src/lib.rs`, and no path `server-entry` matches',
    '- **THEN** `default@1`, `cli@1` and `library@1` are selected in that order, and the composed page plan is '
    '`first-run`, `first-use`, `commands`, `concepts`, `arguments-to-output` and `extension-points`, each once and each '
    'in its own pack\'s words',
    '- **AND** the composed dimensions hold `interfaces` once, in `default@1`\'s words, with `command-line`, `public-api`, '
    '`configuration` and `embedding` after it in that order, and the heading and version line name `default@1`, `cli@1` '
    'and `library@1`',
    '- **AND** a design packet built from that brief record recomposes the same text, page plan included, and confirms its '
    'digest',
    '',
    '#### Scenario: A service with a program entry keeps every interface question',
    '',
    '- **WHEN** the pinned tree holds `Cargo.toml`, `src/main.rs` and `src/server.rs`, and no path `library-entry` matches',
    '- **THEN** `default@1`, `cli@1` and `server@1` are selected in that order',
    '- **AND** the composed dimensions are `language-and-runtime`, `architecture` in `server@1`\'s words, `networking`, '
    '`state-and-persistence`, `concurrency`, `interfaces` in `default@1`\'s words, `command-line`, `configuration` and '
    '`platforms-and-dependencies`, each once and in that order, and the Structure section carries `cli@1`\'s page plan',
    '',
    '#### Scenario: The server selection keeps version 1 and names the new traits',
    '',
    '- **WHEN** the pinned tree holds `src/server.c` and no path `cli-entry` or `library-entry` matches',
    '- **THEN** `default@1` and then `server@1` are selected and the brief carries `polaris-reader-standards-v1` byte for '
    'byte, with no page plan',
    '- **AND** the brief record\'s `shapePacks.traits` carries `cliEntry` and `libraryEntry`, each with `holds` false and no '
    'path, and check\'s structure record carries `traits.cliEntry` and `traits.libraryEntry` and lists `cli-entry@1` and '
    '`library-entry@1` among its `rules`',
    '- **AND** a provider-mode run\'s profile, reader questions, requested assets and rendered bytes are unchanged',
    '',
    '#### Scenario: Excluded paths and near misses hold no trait',
    '',
    '- **WHEN** the pinned tree holds `examples/demo/src/main.rs`, `vendor/lib/src/lib.rs`, '
    '`target/package/seek-0.1.0/src/main.rs`, `tools/main.rs`, a file `__main__.py` in the directory `tests/fixtures`, '
    'a file `__init__.py` in the top-level directory `mysite` and one directly in `src`, and no path `server-entry` '
    'matches',
    '- **THEN** `cliEntry.holds` and `libraryEntry.holds` are false, each with no path, and `default@1` alone is selected',
    '- **AND** the brief\'s composed standards carry no page plan',
    '',
]
lines[n[0]:n[0]] = SCENARIOS
text = '\n'.join(lines)

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
