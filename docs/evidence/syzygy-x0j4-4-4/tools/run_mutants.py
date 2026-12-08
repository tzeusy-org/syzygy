#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.4 (polaris-explanation 0.2.0, M1-D): one mutant per
falsifier of PEX-REQ-020, 021, 022, 033 and 034, one per Unknown path the package adds
(AC-5), two for the placement guard over the new core modules (AC-9), and one per fix
or fixture of the #1203 review residuals this package carries (S1, S3, N1 to N4; S2 is a
wording change and has none). The N1 mutants are the reviewer's own fragments, except X13,
whose line S3 changed. Then one per correction of the #1205 review (B1 to B3, S1 to S3, N1 to
N3; N4 is ac5-U2, and N6 takes the reviewer's E7, E9 and E12 fragments and E1 re-cut).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one
file, runs the conformance file that owns the predicate, records the outcome and restores
the file byte for byte. A mutant whose run reports zero tests, or whose owning rows skip,
counts as survived. The unmutated selection runs twice first, and both runs must agree test
by test (AC-6). Adapted from docs/evidence/syzygy-x0j4-4-3/tools/run_mutants.py; only the
mutants and the record's title differ.

PEX-REQ-034 runs in the e2e tier and drives a headless Chrome: the tool refuses to start
unless SYZYGY_POC_BROWSER names one, and records its build.

Usage, from the repository root of a clean checkout at the commit to record:
  SYZYGY_POC_BROWSER=<chrome> python3 docs/evidence/syzygy-x0j4-4-4/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

T020 = ("integration", "apps/syzygy/src/explain/pex-req-020.test.ts")
T021 = ("integration", "apps/syzygy/src/explain/pex-req-021.test.ts")
T022 = ("integration", "apps/syzygy/src/explain/pex-req-022.test.ts")
T033 = ("integration", "apps/syzygy/src/explain/pex-req-033.test.ts")
T034 = ("e2e", "apps/syzygy/src/explain/pex-req-034.test.ts")
TSTMT = ("unit", "packages/polaris-explanation/src/statements.test.ts")
TEVI = ("unit", "packages/polaris-explanation/src/evidence.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")
TPUB = ("unit", "packages/polaris-explanation/src/publication.test.ts")
T012 = ("integration", "apps/syzygy/src/explain/pex-req-012.test.ts")
T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")
T013 = ("e2e", "apps/syzygy/src/explain/pex-req-013.test.ts")
TSESS = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")

PUB = "packages/polaris-explanation/src/publication.ts"
EVI = "packages/polaris-explanation/src/evidence.ts"
LNK = "packages/polaris-explanation/src/links.ts"
STM = "packages/polaris-explanation/src/statements.ts"
SHP = "packages/polaris-explanation/src/shell-pages.ts"
CMD = "apps/syzygy/src/explain/command.ts"
STEP = "apps/syzygy/src/explain/publish-step.ts"

MUTANTS = [
    # PEX-REQ-020
    ("020-F1a-excluded-read-as-absent", "PEX-REQ-020", "a recorded result that differs from the checker's: an excluded path's reason", EVI,
     "    return source.excluded.has(parsed.path)",
     "    return source.excluded.has('')", T020),
    ("020-F1b-range-unchecked", "PEX-REQ-020", "a recorded result that differs from the checker's: lines past the end resolve", EVI,
     "  if (parsed.end > lines.length) {",
     "  if (parsed.end > lines.length + 100) {", T020),
    ("020-F1c-whitespace-not-folded", "PEX-REQ-020", "a recorded result that differs from the checker's: a quotation differing only in wrapping fails", EVI,
     "  if (parts.length === 1) return parts[0] === source;",
     "  if (parts.length === 1) return quotation === cited;", T020),
    ("020-F1d-quotation-unchecked", "PEX-REQ-020", "a recorded result that differs from the checker's: a quotation differing by a word resolves", EVI,
     "  if (quotation !== null && !quotationMatches(quotation, cited)) {",
     "  if (quotation === '\\u0000' && !quotationMatches(quotation, cited)) {", T020),
    ("020-F1e-elision-tail-anywhere", "PEX-REQ-020", "a recorded result that differs from the checker's: an elided quotation's last part need not end the lines", EVI,
     "  return source.endsWith(last) && lastAt >= at && between(source, lastAt);",
     "  return source.includes(last);", TEVI),
    ("020-F1f-unadmitted-bytes-read", "PEX-REQ-020", "a reference to an unadmitted path resolves: the composition root hands the core every file at the pin", CMD,
     "  for (const file of tree.files) if (admittedPaths.has(file.path)) admittedBytes.set(file.path, file.bytes);",
     "  for (const file of tree.files) admittedBytes.set(file.path, file.bytes);", T020),
    ("020-F2-failure-without-reason", "PEX-REQ-020", "a failing reference with no reason", PUB,
     "      : { id, page: site, reference, result: 'fails', reason: outcome.reason };",
     "      : { id, page: site, reference, result: 'fails' } as EvidenceReference;", T020),
    ("020-F3a-route-other-lines", "PEX-REQ-020", "a route showing text other than the source's at that range: the lines after", EVI,
     "  const cited = lines.slice(parsed.start - 1, parsed.end)",
     "  const cited = lines.slice(parsed.start, parsed.end + 1)", T020),
    ("020-F3b-route-text-rewritten", "PEX-REQ-020", "a route showing text other than the source's at that range: rewritten", PUB,
     "<pre data-pex=\"cited-text\">${escapeHtml(outcome.cited)}</pre>",
     "<pre data-pex=\"cited-text\">${escapeHtml(outcome.cited.toUpperCase())}</pre>", T020),
    # PEX-REQ-021
    ("021-F1a-missing-fragment-resolves", "PEX-REQ-021", "an unresolved internal link not recorded: a missing fragment", LNK,
     "      } else if (fragment !== '' && !(ids.get(target)?.has(fragment) ?? false)) {",
     "      } else if (fragment === '\\u0000' && !(ids.get(target)?.has(fragment) ?? false)) {", T021),
    ("021-F1b-missing-page-resolves", "PEX-REQ-021", "an unresolved internal link not recorded: a missing page", LNK,
     "      } else if (files[target] === undefined && !others.includes(target)) {",
     "      } else if (files[target] === undefined && others.includes(target)) {", T021),
    ("021-F2-unresolved-link-unmarked", "PEX-REQ-021", "a link removed with no mark: the failure recorded but nothing marked where the link stands", PUB,
     "    list.push({ at: link.at, text });",
     "    if (link.result === 'external') list.push({ at: link.at, text });", T021),
    ("021-F3-external-unmarked", "PEX-REQ-021", "an unmarked external link", PUB,
     "      text = `<span ${SHELL_ATTRIBUTE}=\"external\"> (an external link, outside this explanation: not fetched)</span>`;",
     "      text = '';", T021),
    ("021-F4-external-fetched", "PEX-REQ-021", "a request to the external address at the network boundary", STEP,
     "  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');",
     "  for (const check of publication.checks) if (check.check === 'link' && check.result === 'not-run') await fetch(check.subject.split(': ')[1]!).catch(() => undefined);\n  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');", T021),
    # PEX-REQ-022
    ("022-F1-failed-reference-unmarked", "PEX-REQ-022", "a failed reference with no mark", PUB,
     "      mark += failed.mark;",
     "      void failed;", T022),
    ("022-F2-failing-block-dropped", "PEX-REQ-022", "a block removed after failing", PUB,
     "    files[pagePath(file.path)] = outcome.text;",
     "    files[pagePath(file.path)] = outcome.text.replace(/<p data-pex-kind=\"implementation\" data-pex-ref=\"src\\/missing[^]*?<\\/p>/u, '');", T022),
    ("022-F3a-check-called-verification", "PEX-REQ-022", "a wording that asserts truth: a resolving reference's check result", PUB,
     "detail: quotation === null ? 'the cited lines exist in the admitted source at the pinned commit' :",
     "detail: quotation === null ? 'the statement is verified at the pinned commit' :", T022),
    ("022-F3b-kind-called-observed", "PEX-REQ-022", "a wording that asserts observation of an authored statement: a kind label", STM,
     "  implementation: 'what the implementation holds',",
     "  implementation: 'what the implementation holds, observed',", T022),
    ("022-F4-no-sentence-beside-first-mark", "PEX-REQ-022", "a marked page without the sentence on what a mark shows", PUB,
     "    if (path.endsWith('.html')) files[path] = besideFirstMark(files[path]!);",
     "    if (path.endsWith('.none')) files[path] = besideFirstMark(files[path]!);", T022),
    # PEX-REQ-033
    ("033-F1-kind-not-in-words", "PEX-REQ-033", "a kind recoverable only by colour or position: no label in words", PUB,
     "text: `<span ${SHELL_ATTRIBUTE}=\"kind\">[${escapeHtml(KIND_WORDS[kind])}] </span>` });",
     "text: '' });", T033),
    ("033-F2-unmarked-block-passes", "PEX-REQ-033", "an unmarked block published with no failed check", STM,
     "      if (node.kind === 'text' && /[^\\t\\n\\f\\r ]/u.test(node.text)) unmarked.add(owner(parent));",
     "      if (node.kind === 'text' && /\\u0000/u.test(node.text)) unmarked.add(owner(parent));", T033),
    ("033-F3-unreferenced-kind-passes", "PEX-REQ-033", "an unreferenced kind published with no failed check", STM,
     "    if (REFERENCED_KINDS.includes(kind) && !own.some((element) => has(element, 'data-pex-ref'))) {",
     "    if (REFERENCED_KINDS.includes('none' as StatementKind) && !own.some((element) => has(element, 'data-pex-ref'))) {", T033),
    ("033-F4-one-sided-disagreement-passes", "PEX-REQ-033", "a one-sided disagreement passing", STM,
     "    const other = byId.get(otherId);",
     "    const other = byId.get(otherId);\n    if (other === undefined) continue;", T033),
    ("033-F5a-authored-page-without-authorship", "PEX-REQ-033", "a page without the authorship statement: an authored page", PUB,
     "Contents of this explanation</a></p>${context.authorship}` },",
     "Contents of this explanation</a></p>` },", T033),
    ("033-F5b-source-page-without-authorship", "PEX-REQ-033", "a page without the authorship statement: the source page", SHP,
     "    ...(candidate === undefined ? [] : [authorshipStatement(record.recipe.identity, candidate.provider)]),",
     "    ...([] as string[]),", T033),
    ("033-F6-kind-labelled-observed", "PEX-REQ-033", "a kind labelled Observed", STM,
     "  work: 'what the work record shows',",
     "  work: 'what the work record shows, observed',", T033),
    ("033-U1-unknown-without-reason-passes", "PEX-REQ-033", "Unknown carries its reason: an Unknown with none passes", STM,
     "    if (kind === 'unknown' && !own.some(",
     "    if (kind === 'none' as StatementKind && !own.some(", TSTMT),
    # AC-5: the Unknown paths the package adds
    ("ac5-U2-provider-unknown-named", "AC-5", "a stand-in, which no session sent, shows a provider anyway (#1205 review N4)", CMD,
     "  const provider = origin === 'stand-in' ? unknownBecause(STAND_IN_PROVIDER) : providerOfAttempt(current().sends, attempt);",
     "  const provider = origin === 'stand-in' ? 'fixture-provider' : providerOfAttempt(current().sends, attempt);", T033),
    ("ac5-U3-recipe-unknown-hidden", "AC-5", "an Unknown recipe identity rendered as if known", PUB,
     "  const recipe = named(recipeIdentity ?? { unknown: 'the run could not establish the recipe\\'s identity' });",
     "  const recipe = named(isUnknown(recipeIdentity) || recipeIdentity === undefined ? 'unknown' : recipeIdentity);", TSTMT),
    # PEX-REQ-034
    ("034-F1-mark-after-its-block", "PEX-REQ-034", "a qualification outside its statement's block: the shell's marks after the block", PUB,
     "  return holder.close === null ? holder.open.end : holder.close.start;",
     "  return holder.close === null ? holder.open.end : holder.close.end;", T034),
    ("034-F2-mark-hidden", "PEX-REQ-034", "a qualification hidden until interaction: a failure mark not drawn", PUB,
     "  `[${SHELL_ATTRIBUTE}=\"failed-check\"] { border-left: 4px solid #b3261e !important; padding-left: 0.5rem !important; }`,",
     "  `[${SHELL_ATTRIBUTE}=\"failed-check\"] { border-left: 4px solid #b3261e !important; padding-left: 0.5rem !important; display: none !important; }`,", T034),
    ("034-F3-outside-qualification-passes", "PEX-REQ-034", "a qualification outside its statement's block, published with no failed check", STM,
     "    if (!inBlock) {",
     "    if (!inBlock && mark === 'never') {", T034),
    # The #1203 review residuals (S1, S3, N1 to N4), landed as their own commits on this branch
    ('S1a-ring-one-colour', '#1203 S1', "the focus ring in the outline's colour alone, invisible on an author background of that colour", 'packages/polaris-explanation/src/publication.ts',
     ' outline-offset: 2px; box-shadow: 0 0 0 2px #ffffff; position: relative; z-index: 2; }',
     ' outline-offset: 2px; position: relative; z-index: 2; }', T013),
    ('S1b-band-not-shell-only', '#1203 S1', "box-shadow off the shell-only list, so an author stylesheet naming it is not refused as the shell's", 'packages/polaris-explanation/recipe/constructs.json',
     '"outline-offset": "*", "box-shadow": "*", "position"',
     '"outline-offset": "*", "position"', TPUB),
    ('S3a-svg-value-rules-skipped', '#1203 S3', 'an SVG presentation attribute not judged by the value rules', 'packages/polaris-explanation/src/admission.ts',
     '  if (SVG_PRESENTATION.has(name) && !LOCAL_PAINT.test(value)) {',
     "  if (SVG_PRESENTATION.has('') && !LOCAL_PAINT.test(value)) {", TPUB),
    ('S3b-svg-judged-raw', '#1203 S3', 'an SVG presentation attribute judged as written, not decoded', 'packages/polaris-explanation/src/admission.ts',
     'svgValueRules(element, name, value)',
     'svgValueRules(element, name, attribute.value.trim())', TPUB),
    ('S3c-zero-scale', '#1203 S3', 'a zero scale admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (name === 'scale' && numbers.some",
     "if (name === 'scale-' && numbers.some", TPUB),
    ('S3d-flat-matrix', '#1203 S3', 'a matrix with no area admitted', 'packages/polaris-explanation/src/admission.ts',
     'numbers[0]! * numbers[3]! - numbers[1]! * numbers[2]! === 0',
     'numbers[0]! * numbers[3]! - numbers[1]! * numbers[2]! === 1e9', TPUB),
    ('S3e-right-skew', '#1203 S3', 'a right-angle skew admitted', 'packages/polaris-explanation/src/admission.ts',
     'Math.abs(numbers[0]!) % 180 === 90',
     'Math.abs(numbers[0]!) % 180 === 91', TPUB),
    ('S3f-zero-viewbox', '#1203 S3', 'a viewBox of no width admitted', 'packages/polaris-explanation/src/admission.ts',
     'if (numbers.length === 4 && (numbers[2] === 0 || numbers[3] === 0))',
     'if (numbers.length === 5 && (numbers[2] === 0 || numbers[3] === 0))', TPUB),
    ('S3g-no-fill-on-text', '#1203 S3', 'fill="none" on <text> admitted', 'packages/polaris-explanation/src/admission.ts',
     '(SVG_TEXT_ELEMENTS.has(element.name) || [...elementsOf',
     "(SVG_TEXT_ELEMENTS.has('') || [...elementsOf", TPUB),
    ('S3h-no-fill-on-group', '#1203 S3', 'fill="none" on a group holding text admitted', 'packages/polaris-explanation/src/admission.ts',
     ' || [...elementsOf(element.children)].some((inner) => SVG_TEXT_ELEMENTS.has(inner.name))',
     '', TPUB),
    ('S3i-zero-line-height', '#1203 S3', 'a zero line height admitted', 'packages/polaris-explanation/src/admission.ts',
     "'max-width', 'max-height', 'line-height']);",
     "'max-width', 'max-height']);", TPUB),
    ('S3j-zero-track', '#1203 S3', 'a zero grid track admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (zeros > minima) refused.push('a zero track');",
     "if (zeros > minima + 9) refused.push('a zero track');", TPUB),
    ('S3k-minmax-zero-refused', '#1203 S3', 'a zero minimum inside minmax() refused as a zero track', 'packages/polaris-explanation/src/admission.ts',
     "if (zeros > minima) refused.push('a zero track');",
     "if (zeros > 0) refused.push('a zero track');", TPUB),
    ('S3l-currentcolor-background', '#1203 S3', 'background-color: currentcolor admitted', 'packages/polaris-explanation/src/admission.ts',
     "declaration.identifiers.includes('currentcolor')",
     "declaration.identifiers.includes('currentcolour')", TPUB),
    ('N1-X4-heading-parent-only', '#1203 N1', 'reviewer mutant X4-heading-parent-only (#1203 review, adhoc set)', 'packages/polaris-explanation/src/admission.ts',
     'HEADINGS.has(child.name) && ancestors.concat(element.name).some((name) => HEADINGS.has(name))',
     'HEADINGS.has(child.name) && HEADINGS.has(element.name)', TPUB),
    ('N1-X7-slash-not-split', '#1203 N1', 'reviewer mutant X7-slash-not-split (#1203 review, adhoc set)', 'packages/polaris-explanation/src/admission.ts',
     'call.arguments.split(/[\\s,/]+/u)',
     'call.arguments.split(/[\\s,]+/u)', TPUB),
    ('N1-X8-calc-font-size', '#1203 N1', 'reviewer mutant X8-calc-font-size (#1203 review, adhoc set)', 'packages/polaris-explanation/src/admission.ts',
     "const CALC_ALLOWED = new Set(['width', 'min-width', 'max-width', 'height']);",
     "const CALC_ALLOWED = new Set(['width', 'min-width', 'max-width', 'height', 'font-size']);", TPUB),
    ('N1-X12-runon-js-whitespace', '#1203 N1', 'reviewer mutant X12-runon-js-whitespace (#1203 review, adhoc set)', 'packages/polaris-explanation/src/markup.ts',
     "if (after !== undefined && !WHITESPACE.test(after) && after !== '/' && after !== '>') {",
     "if (after !== undefined && !/\\s/u.test(after) && after !== '/' && after !== '>') {", TPUB),
    ('N1-X10-label-any-order', '#1203 N1', 'reviewer mutant X10-label-any-order (#1203 review, adhoc set)', 'packages/polaris-explanation/src/publication.ts',
     'for (let at = 0; at + wanted.length <= words.length; at += 1) {\n    if (wanted.every((word, k) => words[at + k] === word)) return true;\n  }\n  return false;',
     'return wanted.every((word) => words.includes(word));', T012),
    ('N1-X13-max-width-zero-allowed', '#1203 N1', 'reviewer mutant X13-max-width-zero-allowed, on the SIZES line as it stands after S3', 'packages/polaris-explanation/src/admission.ts',
     "const SIZES = new Set(['font-size', 'width', 'height', 'max-width', 'max-height', 'line-height']);",
     "const SIZES = new Set(['font-size', 'width', 'height', 'line-height']);", TPUB),
    ('N2-named-reference-case-folded', '#1203 N2', 'a named reference looked up case-blind, so &Colon; reads as a colon', 'packages/polaris-explanation/src/markup.ts',
     'Object.hasOwn(NAMED, match[3]) ? NAMED[match[3]] : undefined',
     'NAMED[match[3].toLowerCase()]', TPUB),
    ('N3a-url-window', '#1203 N3', 'url( read through a 64-character window, so a quoted address after spaces is classed by its quote', 'packages/polaris-explanation/src/css.ts',
     '    URL_OPEN.lastIndex = i;\n    const url = URL_OPEN.exec(source);',
     '    const url = /^url\\(\\s*/iu.exec(source.slice(i, i + 64));', TPUB),
    ('N3b-comment-before-address', '#1203 N3', 'a stylesheet address classed by its raw text, a leading comment and quote included', 'packages/polaris-explanation/src/admission.ts',
     'classOfAddress(address.replace(/^(?:\\s|\\/\\*[\\s\\S]*?\\*\\/)*["\']?/u, \'\').trim())',
     'classOfAddress(address.trim())', TPUB),
    ('N3c-xurl-read-as-url', '#1203 N3', 'xurl( read as url(, so its argument is reported as a load', 'packages/polaris-explanation/src/css.ts',
     'const URL_OPEN = /(?<![A-Za-z0-9_-])url\\(\\s*/iuy;',
     'const URL_OPEN = /url\\(\\s*/iuy;', TPUB),
    ('N3d-exponent-split', '#1203 N3', "a number's exponent read as a second, negative number", 'packages/polaris-explanation/src/css.ts',
     '(?:[eE][+-]?[0-9]+)?(?:%|[A-Za-z]+)?/u',
     '(?:%|[A-Za-z]+)?/u', TPUB),
    ('N3e-local-paint-raw', '#1203 N3', 'an SVG local paint judged as written, so url(&#35;a) is refused', 'packages/polaris-explanation/src/admission.ts',
     '      read = value;\n',
     '', TPUB),
    ('N3f-local-paint-case', '#1203 N3', 'URL(#a) not read as a local paint', 'packages/polaris-explanation/src/admission.ts',
     'const LOCAL_PAINT = /^url\\(#[A-Za-z][A-Za-z0-9_.-]*\\)$/iu;',
     'const LOCAL_PAINT = /^url\\(#[A-Za-z][A-Za-z0-9_.-]*\\)$/u;', TPUB),
    ('N3g-dl-div-refused', '#1203 N3', 'a <dt> grouped in a <div> child of <dl> refused', 'packages/polaris-explanation/src/admission.ts',
     '!parents.has(element.name) && !grouped)',
     '!parents.has(element.name))', TPUB),
    ('N3h-dl-div-any-depth', '#1203 N3', "a <dt> in a <div> admitted whatever the <div>'s parent", 'packages/polaris-explanation/src/admission.ts',
     "element.name === 'div' && ancestors[ancestors.length - 1] === 'dl'",
     "element.name === 'div' && ancestors.includes('dl')", TPUB),
    ('N4-oracle-ignores-nesting', '#1203 N4', 'the CSSOM oracle reads a rule holding nested rules as a flat rule', 'apps/syzygy/src/explain/pex-req-010.test.ts',
     ': rule.cssRules.length > 0',
     ': rule.cssRules.length > 99', T010),
    # The #1205 review corrections (B1 to B3, S1 to S3, N1 to N3 and N6; N4 is ac5-U2)
    ('B1a-marks-unpinned', '#1205 B1', "the shell's marks not pinned, so an admitted stylesheet draws them dark on dark, tiny and out of the line", 'packages/polaris-explanation/src/publication.ts',
     '`[${SHELL_ATTRIBUTE}], [${SHELL_ATTRIBUTE}] * { color: #1b1b1b !important;',
     '`[data-pex-none] { color: #1b1b1b !important;', T034),
    ('B1b-shell-attribute-selector-admitted', '#1205 B1', 'an authored selector naming a shell attribute admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (list.shellOnly.htmlAttributes.has(attribute.name) || (attribute.name === 'id'",
     "if (list.shellOnly.htmlAttributes.has('') || (attribute.name === 'id'", TPUB),
    ('B1c-shell-id-selector-admitted', '#1205 B1', 'an authored selector naming a pex- id admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (id.toLowerCase().startsWith('pex-')) findings.push",
     "if (id.startsWith('never-')) findings.push", TPUB),
    ('B1d-author-important-admitted', '#1205 B1', "an authored !important admitted, which would outrank the shell's pins", 'packages/polaris-explanation/src/admission.ts',
     "if (property.important && writer !== 'shell') findings.push(",
     "if (property.important && writer === 'nobody') findings.push(", TPUB),
    ('B2a-block-in-link-admitted', '#1205 B2', 'a block inside a link admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (element !== link && element.namespace === 'html' && BLOCKS_IN_LINK.has(element.name)) {",
     "if (element !== link && element.namespace === 'html' && BLOCKS_IN_LINK.has('')) {", TPUB),
    ('B2b-mark-in-link-admitted', '#1205 B2', 'a data-pex- mark on or inside a link admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (attribute.name.startsWith('data-pex-')) findings.push({ class: 'unlisted-construct', detail: `the mark ${attribute.name} on or inside a link",
     "if (attribute.name.startsWith('data-pex-never-')) findings.push({ class: 'unlisted-construct', detail: `the mark ${attribute.name} on or inside a link", TPUB),
    ('B3-reference-in-id-admitted', '#1205 B3', 'a character reference in an id or a mark attribute admitted', 'packages/polaris-explanation/src/admission.ts',
     "if (READ_AS_WRITTEN.has(name) && attribute.value.includes('&')) {",
     "if (READ_AS_WRITTEN.has(name) && attribute.value.includes('&&&')) {", TPUB),
    ('S1-link-address-raw', '#1205 S1', 'the link check reads an address as written, so a decoded or trimmed outside link is a failed internal one', 'packages/polaris-explanation/src/links.ts',
     '      const href = readAddress(written);',
     '      const href = written as string | undefined;', T021),
    ('S2a-elision-cuts-words', '#1205 S2', 'a quoted part meets an elision inside a word', 'packages/polaris-explanation/src/evidence.ts',
     '!(WORD_CHARACTER.test(source[at - 1]!) && WORD_CHARACTER.test(source[at]!))',
     'true', TEVI),
    ('S2b-bare-elision-matches', '#1205 S2', 'an elision alone matches any cited text', 'packages/polaris-explanation/src/evidence.ts',
     "  if (parts.every((part) => part === '')) return false;\n",
     '', TEVI),
    ('S3a-equal-colours-admitted', '#1205 S3', 'a rule whose text colour equals its own background admitted', 'packages/polaris-explanation/src/admission.ts',
     'if (entry.color !== undefined && entry.color === entry.background) {',
     "if (entry.color !== undefined && entry.color === 'never') {", TPUB),
    ('S3b-colour-names-not-read', '#1205 S3', 'a basic colour name not read as its hex, so white on #fff passes', 'packages/polaris-explanation/src/admission.ts',
     'const named = Object.hasOwn(NAMED_COLOURS, v) ? NAMED_COLOURS[v]! : v;',
     'const named = v;', TPUB),
    ('N1a-shell-words-admitted', '#1205 N1', "authored text holding the shell's words admitted", 'packages/polaris-explanation/src/admission.ts',
     'if (said.includes(foldWords(words))) findings.push(',
     "if (said.startsWith(foldWords(words) + 'x')) findings.push(", TPUB),
    ('N1b-shell-words-per-text-node', '#1205 N1', "the shell's words read in one text node only, so an element boundary hides them", 'packages/polaris-explanation/src/admission.ts',
     "    else if (node.kind === 'element') text += textOf(node.children);",
     "    else if (node.kind === 'element') text += '';", TPUB),
    ('N2-mark-on-void-admitted', '#1205 N2', 'a mark on a void element admitted', 'packages/polaris-explanation/src/admission.ts',
     "element.namespace === 'html' && VOID.has(element.name)) {",
     "element.namespace === 'html' && VOID.has('')) {", TPUB),
    ('N3-duplicate-id-admitted', '#1205 N3', 'one id on two elements admitted', 'packages/polaris-explanation/src/admission.ts',
     'if (seen.has(id)) fault(',
     'if (seen.has(`${id}-never`)) fault(', TPUB),
    ('N6-E1-elision-overlap-unchecked', '#1205 N6', 'reviewer mutant E1: the last part may overlap the part before it', 'packages/polaris-explanation/src/evidence.ts',
     'return source.endsWith(last) && lastAt >= at && between(source, lastAt);',
     'return source.endsWith(last) && between(source, lastAt);', TEVI),
    ('N6-E7-not-run-mark-ignored', '#1205 N6', 'reviewer mutant E7-not-run-mark-ignored (#1205 review, adhoc set)', 'packages/polaris-explanation/src/publication.ts',
     "if (value !== 'failed-check' && value !== 'check-not-run') continue;",
     "if (value !== 'failed-check') continue;", T022),
    ('N6-E9-crlf-kept', '#1205 N6', 'reviewer mutant E9-crlf-kept (#1205 review, adhoc set)', 'packages/polaris-explanation/src/evidence.ts',
     "map((line) => (line.endsWith('\\r') ? line.slice(0, -1) : line))",
     'map((line) => line)', TEVI),
    ('N6-E12-skew-only-plus-90', '#1205 N6', 'reviewer mutant E12-skew-only-plus-90 (#1205 review, adhoc set)', 'packages/polaris-explanation/src/admission.ts',
     'Math.abs(numbers[0]!) % 180 === 90',
     'numbers[0]! === 90', TPUB),
    # The #1205 recheck (B1a, B1b, N1, V6)
    ('R-B1a-decoration-unread', '#1205 recheck B1a', "a text decoration's words not read, so a line-through of any thickness and colour is admitted", 'packages/polaris-explanation/src/admission.ts',
     "if (declaration.property === 'text-decoration' && ",
     "if (declaration.property === 'text-decorations' && ", TPUB),
    ('R-B1a-line-through-admitted', '#1205 recheck B1a', "a line-through admitted among the decoration's words", 'packages/polaris-explanation/src/admission.ts',
     "'none', 'underline', 'overline', 'solid',",
     "'none', 'underline', 'overline', 'line-through', 'solid',", TPUB),
    ('R-B1a-first-word-only', '#1205 recheck B1a', "only a decoration's first word read, so a thickness or colour after the line is admitted", 'packages/polaris-explanation/src/admission.ts',
     '.split(/\\s+/u).every((word) => DECORATION_WORDS.has(word))',
     '.split(/\\s+/u).slice(0, 1).every((word) => DECORATION_WORDS.has(word))', TPUB),
    ('R-B1b-marks-not-raised', '#1205 recheck B1b', 'marks not raised above later boxes, so a covering flex or grid item or border paints over them', 'packages/polaris-explanation/src/publication.ts',
     '  `[${SHELL_ATTRIBUTE}] { position: relative !important; z-index: 1 !important; }`,\n',
     '', T034),
    ('R-B1b-position-not-shell-only', '#1205 recheck B1b', "position and z-index not the shell's, so an authored one is not refused as reserved", 'packages/polaris-explanation/recipe/constructs.json',
     ', "position": "*", "z-index": "*" },',
     ' },', TPUB),
    ('R-B1b-focused-link-not-raised', '#1205 recheck B1b', 'a focused link not raised above the marks, so a mark beside it covers part of its ring', 'packages/polaris-explanation/src/publication.ts',
     "box-shadow: 0 0 0 2px #ffffff; position: relative; z-index: 2; }',",
     "box-shadow: 0 0 0 2px #ffffff; }',", T013),
    ('R-N1-case-kept', '#1205 recheck N1', "the shell's words matched only in their own case", 'packages/polaris-explanation/src/admission.ts',
     'return text.toLowerCase().replace(',
     'return text.replace(', TPUB),
    ('R-N1-hyphen-kept', '#1205 recheck N1', 'a hyphen not read as a space, so model-session passes', 'packages/polaris-explanation/src/admission.ts',
     ".replace(/[-\\u2010-\\u2015\\u2212]/gu, ' ')",
     ".replace(/[\\u2010-\\u2015\\u2212]/gu, ' ')", TPUB),
    ('R-N1-bracket-space-kept', '#1205 recheck N1', 'a space beside a colon or bracket kept, so [evidence : x] passes', 'packages/polaris-explanation/src/admission.ts',
     ".replace(/ ?([:[\\]]) ?/gu, '$1')",
     '', TPUB),
    ('R-V6-line-break-kept', '#1205 recheck V6', 'a line break or run of spaces not collapsed, so a phrase split across lines passes', 'packages/polaris-explanation/src/admission.ts',
     ".replace(/\\s+/gu, ' ').replace(/ ?([:[\\]]) ?/gu, '$1');",
     ".replace(/ ?([:[\\]]) ?/gu, '$1');", TPUB),
    # The #1205 second recheck (alignment, vertical-align, the marks' face)
    ('R2-alignment-unread', '#1205 recheck2 alignment', "no alignment read, so end, center and flex-end put overflow before the page's start", 'packages/polaris-explanation/src/admission.ts',
     '  if (ALIGNMENTS.has(declaration.property)) {',
     '  if (ALIGNMENTS.has(`${declaration.property}-never`)) {', TPUB),
    ('R2-alignment-center-admitted', '#1205 recheck2 alignment', 'center admitted among the start alignments', 'packages/polaris-explanation/src/admission.ts',
     "const ALIGNMENT_WORDS = new Set(['normal', 'start', 'flex-start', 'stretch']);",
     "const ALIGNMENT_WORDS = new Set(['normal', 'start', 'flex-start', 'stretch', 'center']);", TPUB),
    ('R2-alignment-end-admitted', '#1205 recheck2 alignment', 'end and flex-end admitted among the start alignments', 'packages/polaris-explanation/src/admission.ts',
     "const ALIGNMENT_WORDS = new Set(['normal', 'start', 'flex-start', 'stretch']);",
     "const ALIGNMENT_WORDS = new Set(['normal', 'start', 'flex-start', 'stretch', 'end', 'flex-end']);", TPUB),
    ('R2-alignment-safe-refused', '#1205 recheck2 alignment', 'safe alignment refused too, so a hostile run aligning safely is refused and the start-of-page row has nothing to show', 'packages/polaris-explanation/src/admission.ts',
     "if (!words.includes('safe') && !words.every(",
     'if (!words.every(', T034),
    ('R2-vertical-align-length-admitted', '#1205 recheck2 vertical-align', 'a vertical-align by a length or percentage admitted', 'packages/polaris-explanation/src/admission.ts',
     "  if (declaration.property === 'vertical-align' && (declaration.numbers.length > 0 || declaration.calls.length > 0)) refused.push(",
     "  if (declaration.property === 'vertical-align-never' && (declaration.numbers.length > 0 || declaration.calls.length > 0)) refused.push(", TPUB),
    ('R2-pin-white-space', '#1205 recheck2 pins', "the marks' wrapping not pinned, so an unbroken statement's marks run off the page", 'packages/polaris-explanation/src/publication.ts',
     "'font-style: normal !important; white-space: normal !important; }',",
     "'font-style: normal !important; }',", T034),
    ('R2-pin-font-weight', '#1205 recheck2 pins', "the marks' weight not pinned, so a hairline weight reaches them", 'packages/polaris-explanation/src/publication.ts',
     " font-weight: 400 !important; '",
     " '", T034),
    ('R2-pin-font-family', '#1205 recheck2 pins', "the marks' face not pinned, so an authored face reaches them", 'packages/polaris-explanation/src/publication.ts',
     ' font-family: system-ui, sans-serif !important; font-weight',
     ' font-weight', T034),
    ('R2-pin-font-style', '#1205 recheck2 pins', "the marks' style not pinned, so italic reaches them", 'packages/polaris-explanation/src/publication.ts',
     "    + 'font-style: normal !important; white-space",
     "    + 'white-space", T034),
    # The merge with M1-E (#1206): an author session's result names its attempt's provider
    ("M1E-session-provider-unknown", "PEX-REQ-033", "an author session's result names no provider, though its attempt's send record names one", 'apps/syzygy/src/explain/command.ts',
     "  const provider = origin === 'stand-in' ? unknownBecause(STAND_IN_PROVIDER) : providerOfAttempt(current().sends, attempt);",
     "  const provider = unknownBecause(STAND_IN_PROVIDER);", TSESS),
    # AC-9
    ("guard-K1-new-core-module-imports-fs", "AC-9", "a new core module imports a file-system module", EVI,
     "import { decodeUtf8 } from '@syzygy/support';",
     "import { decodeUtf8 } from '@syzygy/support';\nimport 'node:fs';", TGUARD),
    ("guard-K2-new-core-module-reads-process", "AC-9", "a new core module reads a global outside the allow-list", LNK,
     "const EXTERNAL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\\/\\/)/u;",
     "const EXTERNAL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\\/\\/)/u;\nexport const CWD = process.cwd();", TGUARD),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def run_tests(project: str, files: list[str]) -> dict:
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT, capture_output=True, text=True, timeout=600)
        tests: list[tuple[str, str]] = []
        if report.exists():
            data = json.loads(report.read_text())
            for result in data.get("testResults", []):
                for case in result.get("assertionResults", []):
                    tests.append((case["fullName"], case["status"]))
        return {
            "exitCode": proc.returncode,
            "total": len(tests),
            "failed": sorted(name for name, status in tests if status == "failed"),
            "skipped": sorted(name for name, status in tests if status in ("skipped", "pending", "todo")),
            "states": sorted(tests),
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    browser = os.environ.get("SYZYGY_POC_BROWSER", "")
    if browser == "":
        print("SYZYGY_POC_BROWSER must name a Chrome: PEX-REQ-034 drives one", file=sys.stderr)
        return 2
    browser_build = subprocess.run([browser, "--version"], capture_output=True, text=True).stdout.strip()
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in MUTANTS})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _old, _new, (project, test) in MUTANTS:
        selections.setdefault(project, [])
        if test not in selections[project]:
            selections[project].append(test)
    unmutated = []
    for attempt in (1, 2):
        for project, files in sorted(selections.items()):
            result = run_tests(project, files)
            unmutated.append({"attempt": attempt, "project": project, "files": files, "exitCode": result["exitCode"],
                              "total": result["total"], "failed": result["failed"], "skipped": result["skipped"], "states": result["states"]})
    by_project = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 and entry["skipped"] == [] for entry in unmutated)

    records = []
    for mutant_id, requirement, falsifier, file, old, new, (project, test) in MUTANTS:
        target = ROOT / file
        original = target.read_bytes()
        text = original.decode("utf-8")
        if old is None:
            mutated, old_written = text + new, "<end of file>"
        else:
            if text.count(old) != 1:
                print(f"{mutant_id}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
                return 2
            mutated, old_written = text.replace(old, new), old
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, [test])
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0 and not result["skipped"]
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old_written, "new": new,
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"], "skippedTests": result["skipped"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.4.4 rule-6 mutants: PEX-REQ-020, 021, 022, 033 and 034, their AC-5 paths, the AC-9 placement guard, the #1203 review residuals, the #1205 review corrections and its two rechecks",
        "bead": "syzygy-x0j4.4.4",
        "browser": {"executable": browser, "build": browser_build},
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-4/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    sys.exit(main())
