#!/usr/bin/env python3
"""Build, over top-unit coverage 2.84 (first drafted over claim-ledger equality 2.83, rebuilt when 2.84 landed first), the MODIFIED REQ-polaris-generation-034 in which two more shape packs, for command-line
tools and for libraries, each carry a page plan, selected by two new trait rules (syzygy-3efd.44, pursuit 2026-11-21 Q9 S2).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: cli_library_packs_build_spec.py <worktree> <out>.

1. Three paragraphs right after the predecessor's shape-pack paragraph that begins "The brief SHALL carry the reader standards with
   RS-11's dimension bullets" (design.md D1 to D5): the second pack format and the two packs, byte for byte; the two trait rules; and
   the page plan's composition, where it goes in the composed text, and what the brief record and check's structure record gain.
2. Four scenarios right after the scenario "Pack selection recorded and deterministic" (design.md D6).
"""
import pathlib
import sys

V = '2.69'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier top-unit coverage'
PRED_VERSION = '2.84'
PRED_NAME = 'top-unit coverage'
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
    'interfaces': ('  - Interfaces: the commands and subcommands, their flags and arguments,',
                   '    what each reads and writes (files, standard input and output), its exit',
                   '    codes, and which of these are stable.'),
    'configuration': ('  - Configuration: configuration files, environment variables and their',
                      '    defaults, and which one overrides which.'),
    'first-use': ('  - A first run: installing the tool, then one command from start to',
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

PACKS = (
    f'From version {V} this Syzygy ships four shape packs. A pack may also be of format `polaris-dossier-shape-pack/2`, a '
    'pack of format `polaris-dossier-shape-pack/1` in every respect but one: after `dimensions` it carries one more member, '
    '`pagePlan`, a list of at least one `{"id", "order", "lines"}`, each entry\'s `id` unique in its pack, its `order` a '
    'positive integer and its `lines` one bullet in the form a dimension\'s lines take. A page-plan entry is a page or a '
    'section the pack suggests for a repository of its shape; it is advice to the authoring session, and check tests no '
    'draft against it. `default@1` and `server@1` keep format `polaris-dossier-shape-pack/1` and every byte. `cli`, '
    'version 1, of format `polaris-dossier-shape-pack/2`, is selected by the trait `cli-entry`; its dimensions are '
    f'`interfaces` (order 60), the lines {q(*CLI["interfaces"])}, and `configuration` (65), the lines '
    f'{q(*CLI["configuration"])}; its page plan is `first-use` (10), the lines {q(*CLI["first-use"])}, `commands` (20), '
    f'the lines {q(*CLI["commands"])}, and `arguments-to-output` (30), the lines {q(*CLI["arguments-to-output"])}. '
    '`library`, version 1, of format `polaris-dossier-shape-pack/2`, is selected by the trait `library-entry`; its '
    f'dimensions are `public-api` (62), the lines {q(*LIBRARY["public-api"])}, and `embedding` (66), the lines '
    f'{q(*LIBRARY["embedding"])}; its page plan is `first-use` (10), the lines {q(*LIBRARY["first-use"])}, `concepts` '
    f'(20), the lines {q(*LIBRARY["concepts"])}, and `extension-points` (30), the lines '
    f'{q(*LIBRARY["extension-points"])}. Neither pack carries a server-only dimension.')

TRAITS = (
    f'From version {V} the trait profile has three trait rules. `cli-entry`, version 1, matches a blob path that neither '
    'the vendored-path nor the generated-path rule sets apart, that the tests-path rule does not match and that has no '
    'directory segment `example`, `examples`, `sample`, `samples`, `demo` or `demos` (the paths `server-entry` reads), and '
    'that is a file named `main.rs` whose parent directory is named `src`, a file whose name ends in `.rs` and whose parent '
    'directory is named `bin` and lies directly inside a directory named `src`, or a file named `__main__.py`, every name '
    'compared exactly. `library-entry`, version 1, matches such a path that is a file named `lib.rs` whose parent directory '
    'is named `src`, or a file named `__init__.py` whose parent directory is a top-level directory of the tree or lies '
    'directly inside a top-level directory named `src`. Each trait holds when at least one path matches, and a path a '
    'secret detector matches, or under one it matches, is left out as for `server-entry`. Like `server-entry`, each is a '
    'heuristic over names: it states what matched, never that the project is a command-line tool or a library. Selection '
    'is as before, the default pack and then every pack whose trait holds in identity code-unit order, so a tree where all '
    'three hold selects `default@1`, `cli@1`, `library@1` and `server@1`, in that order.')

PLAN = (
    'The page plan SHALL compose as the dimensions do: starting from no entry, each selected pack is applied in selection '
    'order, an entry replacing one of the same `id` from an earlier pack and any other being added, and the composed entries '
    'are ordered by `order`, then by `id`; so a topic two packs suggest under one identity appears once, in the later pack\'s '
    'words. Where the composed plan holds at least one entry, the composed standards text also carries, immediately before '
    'the line `- Source: REQ-002; REQ-004.` that ends its Structure section, the three lines '
    f'{q(*PLAN_HEAD)}, then the composed entries\' lines in order; where it holds none, nothing is inserted. The text is '
    '`polaris-reader-standards-v1` byte for byte exactly when the composed dimensions\' lines are that version\'s and the '
    'composed plan holds no entry, as for the selection `default@1`, `server@1`; any other selection gives a composed text, '
    'with its version-line suffix, heading, digest, sentence and `readerStandards` as the paragraphs above state, and the '
    'rendered-design packet recomposes it, page plan included, from the packs the brief record names. The brief record\'s '
    '`shapePacks.traits`, where derived, SHALL carry after `serverEntry` the members `cliEntry` and `libraryEntry`, each '
    '`{"rule", "ruleVersion", "holds", "paths", "pathsNotListed"}` in `serverEntry`\'s form with `rule` `cli-entry` and '
    '`library-entry`; `because` is `trait cli-entry holds` for `cli@1` and `trait library-entry holds` for `library@1`. '
    'Check\'s structure record SHALL carry after `traits.serverEntry` the members `traits.cliEntry` and `traits.libraryEntry`, '
    '`{"rule": "cli-entry@1", "holds", "listed", "notListed"}` and `{"rule": "library-entry@1", …}` in the same form, and '
    '`cli-entry@1` and `library-entry@1`, in that order, right after `server-entry@1` among its `rules`. The draft schema '
    'and the brief\'s version are unchanged, and shape packs still reach only the operator-agent brief and design packet: '
    'the provider mode is unchanged.')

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
    '- **WHEN** an operator-agent run\'s pinned tree is a Rust crate whose paths are `Cargo.toml`, `src/main.rs`, '
    '`src/args.rs`, `src/search.rs` and `tests/cli_test.rs`',
    '- **THEN** the brief record\'s `shapePacks` selects `default@1` and then `cli@1`, `cliEntry.holds` is true with the one '
    'path `src/main.rs`, and `serverEntry.holds` and `libraryEntry.holds` are false',
    '- **AND** the brief carries the composed standards whose RS-11 dimensions are `default@1`\'s with `interfaces` in '
    '`cli@1`\'s words and `configuration` after it, and whose Structure section carries, before its source line, the lines '
    f'{plan_lines(CLI["first-use"], CLI["commands"], CLI["arguments-to-output"])}',
    '- **AND** the brief carries none of the strings `Networking:`, `Public API:` and `A first use:`',
    '',
    '#### Scenario: A library gets its pack and page plan',
    '',
    '- **WHEN** the pinned tree is a Python library holding `pyproject.toml`, a package directory `src/routekit` with the '
    'files `__init__.py`, `app.py` and `routing.py`, a directory `tests` with `conftest.py` and `test_app.py`, and a '
    'directory `docs` with `conf.py`',
    '- **THEN** `default@1` and then `library@1` are selected, `libraryEntry.holds` is true and its `paths` name one path, '
    'the package\'s `__init__.py`, and `cliEntry.holds` is false',
    '- **AND** the composed dimensions are `default@1`\'s with `public-api` and `embedding` added after `interfaces`, and '
    'the Structure section carries the lines '
    f'{plan_lines(LIBRARY["first-use"], LIBRARY["concepts"], LIBRARY["extension-points"])}',
    '',
    '#### Scenario: Two packs compose one page plan with no repeated topic',
    '',
    '- **WHEN** the pinned tree holds both `src/main.rs` and `src/lib.rs`',
    '- **THEN** `default@1`, `cli@1` and `library@1` are selected in that order, and the composed page plan is '
    '`first-use` in `library@1`\'s words, then `commands`, `concepts`, `arguments-to-output` and `extension-points`, each '
    'once',
    '- **AND** the composed dimensions hold `interfaces` once, in `cli@1`\'s words, with `public-api`, `configuration` and '
    '`embedding` after it in that order, and the heading and version line name `default@1`, `cli@1` and `library@1`',
    '- **AND** a design packet built from that brief record recomposes the same text, page plan included, and confirms its '
    'digest',
    '',
    '#### Scenario: The server selection keeps version 1 and names the new traits',
    '',
    '- **WHEN** the pinned tree holds `src/server.c` and no path `cli-entry` or `library-entry` matches, or holds '
    '`examples/demo/src/main.rs`, a file `__main__.py` in `tests/fixtures` and `vendor/lib/src/lib.rs` only beside it',
    '- **THEN** `default@1` and then `server@1` are selected and the brief carries `polaris-reader-standards-v1` byte for '
    'byte, with no page plan',
    '- **AND** the brief record\'s `shapePacks.traits` carries `cliEntry` and `libraryEntry`, each with `holds` false and no '
    'path, and check\'s structure record carries `traits.cliEntry` and `traits.libraryEntry` and lists `cli-entry@1` and '
    '`library-entry@1` among its `rules`',
    '- **AND** a provider-mode run\'s profile, reader questions, requested assets and rendered bytes are unchanged',
    '',
]
lines[n[0]:n[0]] = SCENARIOS
text = '\n'.join(lines)

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
