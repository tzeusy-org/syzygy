// CLI router for `syzygy site <launch|polaris|orrery|trajectory|join|check|diff|run|providers|--help>`.
import type { ContractCheckItem, ContractCheckResult } from './contract.js';
import { checkSite } from './check.js';
import { diffSites, type DiffSitesResult } from './diff.js';
import { joinSite, type JoinResult } from './join.js';
import { launchSite, type LaunchOptions, type LaunchResult } from './launch.js';
import {
  linkOrrery,
  recordOrrery,
  type LinkOrreryOptions,
  type LinkOrreryResult,
  type RecordOrreryOptions,
  type RecordOrreryResult,
} from './orrery.js';
import { renderOrreryPage, type OrreryPageResult } from './orrery-page.js';
import { recordPolaris, type RecordPolarisResult } from './polaris.js';
import { renderPolarisPage, type PolarisPageResult } from './polaris-page.js';
import { inspectProviders, type ProvidersInspection } from './providers.js';
import { runSite, type RunSiteOptions, type RunSiteResult } from './run.js';
import { admitPublicPayload, hasSecretInRecord, sanitizeErrorOutput, sanitizeErrorPayload } from './screen.js';
import {
  linkTrajectory,
  recordTrajectory,
  type LinkTrajectoryResult,
  type RecordTrajectoryOptions,
  type RecordTrajectoryResult,
} from './trajectory.js';
import { renderTrajectoryPage, type TrajectoryPageResult } from './trajectory-page.js';
import {
  exportTrajectoryV02,
  type ExportTrajectoryV02Options,
  type ExportTrajectoryV02Result,
} from './trajectory-v02.js';

export interface SiteCliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

const ROOT_USAGE = `syzygy site — platform harness for local three-surface Syzygy sites (contract 1)

Usage: node apps/syzygy/dist/main.js site <subcommand> [options]

Subcommands:
  launch <project> --out <dir> [options]       Pin project, write capture.json and shared assets/
  polaris <record|page> [options]              Extract Polaris goals (record) or render polaris/index.html (page)
  orrery <record|link|page> [options]          Record parts, link to goals, or render orrery/index.html
  trajectory <record|link|page|export-v02>     Import work, link surfaces, render trajectory/index.html, or export v02
  join <out> [--json]                          Build front page index.html and compute four gaps
  check <out> [--json]                         Run all seven site-contract checks
  diff <outA> <outB> [--json]                  Compare two validated site captures across surfaces and gaps
  run <project> --out <dir> [options]          Run full deterministic pipeline (launch -> record -> link -> page -> join -> check)
  providers [--root <dir>] [--json]            Validate providers.json stage declarations and entry file presence

Offline mode:
  Pass \`--no-remote --no-live-trackers\` to \`site run\` (or \`--no-remote\` to \`site launch\` and
  \`--no-live-trackers\` to \`site trajectory record\`) to skip all remote drift checks and live bd/gh queries.

Run \`syzygy site <subcommand> --help\` for subcommand options.
`;

const ORRERY_USAGE = `syzygy site orrery — deterministic Orrery extractor, linker, and page renderer

Usage: node apps/syzygy/dist/main.js site orrery <subcommand> [options]

Subcommands:
  record <project> --out <dir> [options]       Record parts and dependencies into <dir>/data/orrery.json
  link <project> --out <dir> [options]         Link parts to active Polaris goals (realizes)
  page <out> [--json]                          Render <out>/orrery/index.html

Run \`syzygy site orrery <subcommand> --help\` for subcommand options.
`;

const ORRERY_RECORD_USAGE = `Usage: node apps/syzygy/dist/main.js site orrery record <project> --out <dir> [options]

Options:
  --out <dir>               Output site directory containing data/capture.json
  --snapshot <path>         Consume a map-snapshot/1.0 JSON file instead of Git-tree fallback
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const ORRERY_LINK_USAGE = `Usage: node apps/syzygy/dist/main.js site orrery link <project> --out <dir> [options]

Options:
  --out <dir>               Output site directory containing data/capture.json and data/orrery.json
  --snapshot <path>         Use capability mappings from a validated map-snapshot/1.0 JSON file
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const ORRERY_PAGE_USAGE = `Usage: node apps/syzygy/dist/main.js site orrery page <out> [--json]

Options:
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const DIFF_USAGE = `Usage: node apps/syzygy/dist/main.js site diff <outA> <outB> [--json]

Options:
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const RUN_USAGE = `Usage: node apps/syzygy/dist/main.js site run <project> --out <dir> [options]

Options:
  --out <dir>               Output site directory (must be outside project and any Git repo)
  --tool <name>             Tool identifier written to capture.madeBy.tool (default: syzygy)
  --provider <name>         Model provider written to capture.madeBy.provider (default: none)
  --allow-behind            Allow launch when HEAD is behind remote default branch
  --allow-folder            Allow launch on a plain folder without Git version control
  --no-remote               Offline launch: skip remote comparison (sets behindRemote to "unknown")
  --snapshot <path>         Consume a map-snapshot/1.0 JSON file for Orrery record and link
  --beads-file <path>       Read Beads JSON issues from file instead of running bd
  --gh-issues-file <path>   Read GitHub issues JSON from file instead of running gh
  --gh-prs-file <path>      Read GitHub pull requests JSON from file instead of running gh
  --no-live-trackers        Offline trackers: skip live bd/gh tracker commands
  --closed-days <n>         Include closed work items closed within N days before capture (default: 30)
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit

Offline example:
  node apps/syzygy/dist/main.js site run <project> --out <dir> --no-remote --no-live-trackers
`;

const TRAJECTORY_USAGE = `syzygy site trajectory — deterministic Trajectory importers, linker, page renderer, and v02 exporter

Usage: node apps/syzygy/dist/main.js site trajectory <subcommand> [options]

Subcommands:
  record <project> --out <dir> [options]       Import work items into <dir>/data/trajectory.json
  link <project> --out <dir> [--json]          Link work items to active Polaris goals and Orrery parts
  page <out> [--json]                          Render <out>/trajectory/index.html
  export-v02 <out> --to <dir> [options]        Export profile-0.2 RDF atlas snapshot and catalog entry

Run \`syzygy site trajectory <subcommand> --help\` for subcommand options.
`;

const TRAJECTORY_RECORD_USAGE = `Usage: node apps/syzygy/dist/main.js site trajectory record <project> --out <dir> [options]

Options:
  --out <dir>               Output site directory containing data/capture.json
  --beads-file <path>       Read Beads JSON issues from file instead of running bd
  --gh-issues-file <path>   Read GitHub issues JSON from file instead of running gh
  --gh-prs-file <path>      Read GitHub pull requests JSON from file instead of running gh
  --no-live-trackers        Skip live bd/gh tracker commands
  --closed-days <n>         Include closed items closed within N days before capture (default: 30)
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const TRAJECTORY_LINK_USAGE = `Usage: node apps/syzygy/dist/main.js site trajectory link <project> --out <dir> [--json]

Options:
  --out <dir>               Output site directory containing data/capture.json and data/trajectory.json
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const TRAJECTORY_PAGE_USAGE = `Usage: node apps/syzygy/dist/main.js site trajectory page <out> [--json]

Options:
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const TRAJECTORY_EXPORT_V02_USAGE = `Usage: node apps/syzygy/dist/main.js site trajectory export-v02 <out> --to <dir> [options]

Options:
  --to <dir>                Target directory for trajectory-v02.nt and catalog-entry.json
  --capture-iri <iri>       Override capture snapshot IRI
  --identity <name>         Override source identity literal
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
`;

const POLARIS_USAGE = `syzygy site polaris — deterministic Polaris extractor and page renderer

Usage: node apps/syzygy/dist/main.js site polaris <subcommand> [options]

Subcommands:
  record <project> --out <dir> [--json]   Extract goals into <dir>/data/polaris.json
  page <out> [--json]                     Render <out>/polaris/index.html and verify reader questions

Run \`syzygy site polaris <subcommand> --help\` for subcommand options.
`;

const POLARIS_RECORD_USAGE = `Usage: node apps/syzygy/dist/main.js site polaris record <project> --out <dir> [--json]

Options:
  --out <dir>           Output site directory containing data/capture.json
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

const POLARIS_PAGE_USAGE = `Usage: node apps/syzygy/dist/main.js site polaris page <out> [--json]

Options:
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

const LAUNCH_USAGE = `Usage: node apps/syzygy/dist/main.js site launch <project> --out <dir> [options]

Options:
  --out <dir>           Output site directory (must be outside project and any Git repo)
  --tool <name>         Tool identifier written to capture.madeBy.tool (default: syzygy)
  --provider <name>     Model provider written to capture.madeBy.provider (default: unknown)
  --allow-behind        Allow launch when HEAD is behind remote default branch
  --allow-folder        Allow launch on a plain folder without Git version control
  --no-remote           Skip remote comparison (sets behindRemote to "unknown")
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

const JOIN_USAGE = `Usage: node apps/syzygy/dist/main.js site join <out> [--json]

Options:
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

const CHECK_USAGE = `Usage: node apps/syzygy/dist/main.js site check <out> [--json]

Options:
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

const PROVIDERS_USAGE = `Usage: node apps/syzygy/dist/main.js site providers [--root <dir>] [--json]

Validates providers.json stage declarations and checks whether declared entry files exist on disk.
Does not execute adapters or verify runtime executability.

Options:
  --root <dir>          Syzygy repository root (default: current working directory)
  --json                Emit structured JSON output
  --help, -h            Print this usage and exit
`;

interface ParsedSubcommand {
  readonly help: boolean;
  readonly values: ReadonlyMap<string, string>;
  readonly flags: ReadonlySet<string>;
  readonly positionals: readonly string[];
}

function parseSubcommandArgs(
  args: readonly string[],
  valuedNames: readonly string[],
  booleanNames: readonly string[],
): { readonly ok: true; readonly parsed: ParsedSubcommand } | { readonly ok: false; readonly error: string } {
  const valuedSet = new Set(valuedNames);
  const booleanSet = new Set(booleanNames);
  const values = new Map<string, string>();
  const flags = new Set<string>();
  const positionals: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]!;
    if (token === '--help' || token === '-h') {
      return { ok: true, parsed: { help: true, values, flags, positionals } };
    }
    if (valuedSet.has(token)) {
      if (values.has(token)) return { ok: false, error: `option ${token} is repeated` };
      const next = args[i + 1];
      if (next === undefined || next.startsWith('-')) return { ok: false, error: `option ${token} requires a value` };
      values.set(token, next);
      i += 1;
      continue;
    }
    if (booleanSet.has(token)) {
      flags.add(token);
      continue;
    }
    if (token.startsWith('-')) {
      return { ok: false, error: `unknown option ${token}` };
    }
    positionals.push(token);
  }
  return { ok: true, parsed: { help: false, values, flags, positionals } };
}

function parseClosedDays(raw: string | undefined): { readonly ok: true; readonly value: number | undefined } | { readonly ok: false; readonly error: string } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (!/^\d+(?:\.\d+)?$/u.test(raw)) {
    return { ok: false, error: `invalid --closed-days value ${JSON.stringify(raw)}` };
  }
  return { ok: true, value: Number(raw) };
}

interface SubcommandSpec<TResult> {
  readonly name: string;
  readonly usage: string;
  readonly valued: readonly string[];
  readonly booleans: readonly string[];
  readonly positionalsCount: number;
  readonly requiredValues?: readonly string[];
  readonly requiresHint: string;
  readonly validate?: (parsed: ParsedSubcommand) => string | null;
  readonly execute: (parsed: ParsedSubcommand) => TResult | Promise<TResult>;
  readonly isSuccess: (result: TResult) => boolean;
  readonly formatSuccess: (result: TResult) => string;
  readonly formatError?: (result: TResult) => string;
  readonly exitCode?: (result: TResult) => number;
}

async function runSubcommand<TResult>(
  args: readonly string[],
  io: SiteCliIo,
  spec: SubcommandSpec<TResult>,
): Promise<number> {
  const parsedRes = parseSubcommandArgs(args, spec.valued, spec.booleans);
  if (!parsedRes.ok) {
    const safeErr = sanitizeErrorOutput(parsedRes.error, 'invalid command-line argument (withheld by SEC-5)');
    io.stderr(`syzygy site ${spec.name}: ${safeErr}\n\n${spec.usage}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(spec.usage);
    return 0;
  }
  const missingReq = (spec.requiredValues ?? []).some((opt) => parsed.values.get(opt) === undefined);
  if (parsed.positionals.length !== spec.positionalsCount || missingReq) {
    const detail =
      spec.positionalsCount === 0 && parsed.positionals.length > 0
        ? `unexpected argument ${parsed.positionals[0]}`
        : `requires ${spec.requiresHint}`;
    const safeDetail = sanitizeErrorOutput(detail, 'invalid command-line arguments (withheld by SEC-5)');
    io.stderr(`syzygy site ${spec.name}: ${safeDetail}\n\n${spec.usage}`);
    return 2;
  }
  if (spec.validate !== undefined) {
    const validationErr = spec.validate(parsed);
    if (validationErr !== null) {
      const safeValErr = sanitizeErrorOutput(validationErr, 'invalid option value (withheld by SEC-5)');
      io.stderr(`syzygy site ${spec.name}: ${safeValErr}\n\n${spec.usage}`);
      return 2;
    }
  }
  const json = parsed.flags.has('--json');
  let result: TResult;
  try {
    result = await spec.execute(parsed);
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const safeMsg = sanitizeErrorOutput(rawMsg, 'unexpected internal error');
    if (json) io.stdout(`${JSON.stringify({ ok: false, error: safeMsg }, null, 2)}\n`);
    io.stderr(`syzygy site ${spec.name}: ${safeMsg}\n`);
    return 1;
  }
  if (!spec.isSuccess(result)) {
    if (json) {
      const sanitized = sanitizeErrorPayload(result);
      const admittedErr = admitPublicPayload(sanitized, `${spec.name}:error`);
      io.stdout(
        `${JSON.stringify(admittedErr.ok ? admittedErr.value : { ok: false, error: 'Error detail withheld under SEC-5 secret screening.' }, null, 2)}\n`,
      );
    }
    if (spec.formatError !== undefined) {
      const safeErr = sanitizeErrorOutput(spec.formatError(result), 'command failed (detail withheld by SEC-5)');
      io.stderr(`syzygy site ${spec.name}: ${safeErr}\n`);
    }
    return spec.exitCode ? spec.exitCode(result) : 1;
  }
  if (json) {
    const admitted = admitPublicPayload(result, spec.name);
    if (!admitted.ok) {
      const msg = `Output withheld under SEC-5 secret screening (${admitted.paths.slice(0, 5).join(', ')}).`;
      io.stdout(`${JSON.stringify({ ok: false, error: msg }, null, 2)}\n`);
      io.stderr(`syzygy site ${spec.name}: ${msg}\n`);
      return 2;
    }
    io.stdout(`${JSON.stringify(admitted.value, null, 2)}\n`);
    return spec.exitCode ? spec.exitCode(result) : 0;
  }
  const formatted = spec.formatSuccess(result);
  if (hasSecretInRecord(formatted)) {
    io.stderr(`syzygy site ${spec.name}: output withheld under SEC-5 secret screening.\n`);
    return 2;
  }
  io.stdout(formatted);
  return spec.exitCode ? spec.exitCode(result) : 0;
}

function formatLaunchText(result: Extract<LaunchResult, { readonly ok: true }>): string {
  const c = result.capture;
  const rev = c.revision ?? 'none (plain folder)';
  const lines = [
    `site launch: ${c.project.name} (${c.project.kind})`,
    `  project:      ${c.project.path}`,
    `  revision:     ${rev}`,
    `  uncommitted:  ${c.project.kind === 'folder' ? 'n/a' : c.uncommitted === null ? 'unknown' : String(c.uncommitted)}`,
    `  behindRemote: ${c.behindRemote === null ? 'n/a' : String(c.behindRemote)}`,
    `  out:          ${result.outDir}`,
    `  written:      ${result.filesWritten.join(', ')}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatJoinText(result: JoinResult): string {
  const lines = [
    `site join: ${result.indexPath}`,
    `  headline [${result.headline.label}]: ${result.headline.text}`,
    ...result.gaps.map((gap) => `  gap ${gap.key}: ${gap.count}/${gap.total}`),
  ];
  return `${lines.join('\n')}\n`;
}

function formatCheckItem(item: ContractCheckItem): string {
  const status = item.passed ? 'PASS' : 'FAIL';
  const head = `[${status}] ${item.id}. ${item.name} (checked: ${item.checked}) — ${item.detail}`;
  if (item.failures.length === 0) return head;
  return `${head}\n${item.failures.map((f) => `       - ${f}`).join('\n')}`;
}

function formatCheckText(result: ContractCheckResult): string {
  const passedCount = result.checks.filter((c) => c.passed).length;
  const failedCount = result.checks.length - passedCount;
  return `${[
    ...result.checks.map(formatCheckItem),
    `site check: ${result.checks.length} checks, ${passedCount} passed, ${failedCount} failed`,
  ].join('\n')}\n`;
}

function formatProvidersText(result: Extract<ProvidersInspection, { readonly ok: true }>): string {
  const lines = [
    `providers (${result.providersFile}):`,
    `  scope: ${result.inspectionScope}`,
  ];
  for (const s of result.surfaces) {
    const availability = s.entry === null ? 'none' : s.entryAvailable ? 'present' : 'missing';
    const stages = s.stages.length > 0 ? ` declared-stages=[${s.stages.join(',')}]` : '';
    lines.push(`  ${s.surface.padEnd(11)} mode=${s.mode.padEnd(10)} entry-file=${availability.padEnd(8)}${stages} ${s.entry ?? '—'}`);
    if (s.supplements && s.supplements.length > 0) {
      for (const sup of s.supplements) {
        const supAvail = sup.entry === null ? 'none' : sup.entryAvailable ? 'present' : 'missing';
        const opt = sup.optIn ? ' opt-in' : '';
        lines.push(`    + supplement ${sup.name}: mode=${sup.mode} entry-file=${supAvail}${opt} target=${sup.targetDir ?? '—'}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

function formatPolarisRecordText(result: Extract<RecordPolarisResult, { readonly ok: true }>): string {
  const r = result.record;
  const readSources = r.sources.filter((s) => s.status === 'read').length;
  const lines = [
    `site polaris record: ${result.dataPath}`,
    `  headline [${r.headline.label}]: ${r.headline.text}`,
    `  entities:      ${r.entities.length} (preserved IDs: ${result.preservedIds})`,
    `  links:         ${r.links.length}`,
    `  disagreements: ${r.disagreements.length}`,
    `  unknowns:      ${r.unknowns.length}`,
    `  sources:       ${readSources} read / ${r.sources.length} checked`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatPolarisPageText(result: PolarisPageResult): string {
  const rq = result.readerQuestions;
  const passedCount = rq.checks.filter((c) => c.passed).length;
  const lines = [
    `site polaris page: ${result.pagePath}`,
    `  entities:         ${result.entitiesRendered}`,
    `  incoming links:   ${result.incomingRealizes} realizes, ${result.incomingServes} serves`,
    `  supplement link:  ${result.supplementLinked ? 'yes' : 'no'}`,
    `  reader questions: ${passedCount}/${rq.checks.length} passed`,
    ...rq.checks.map((c) => {
      const head = `    [${c.passed ? 'PASS' : 'FAIL'}] ${c.id}: ${c.question}`;
      if (c.failures.length === 0) return head;
      return `${head}\n${c.failures.map((f) => `           - ${f}`).join('\n')}`;
    }),
  ];
  return `${lines.join('\n')}\n`;
}

function formatTrajectoryRecordText(result: Extract<RecordTrajectoryResult, { readonly ok: true }>): string {
  const r = result.record;
  const readSources = r.sources.filter((s) => s.status === 'read' || s.status === 'partial').length;
  const totalStr = r.coverage.total === null ? 'unknown' : String(r.coverage.total);
  const lines = [
    `site trajectory record: ${result.dataPath}`,
    `  headline [${r.headline.label}]: ${r.headline.text}`,
    `  entities:      ${r.entities.length} (total: ${totalStr})`,
    `  links:         ${r.links.length}`,
    `  unknowns:      ${r.unknowns.length}`,
    `  sources:       ${readSources} read/partial / ${r.sources.length} checked`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatTrajectoryLinkText(result: Extract<LinkTrajectoryResult, { readonly ok: true }>): string {
  const lines = [
    `site trajectory link: ${result.dataPath}`,
    `  serves links:     ${result.linkedServes}`,
    `  touches links:    ${result.linkedTouches}`,
    `  requires kept:    ${result.preservedRequires}`,
    `  total links:      ${result.record.links.length}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatTrajectoryPageText(result: TrajectoryPageResult): string {
  const lines = [
    `site trajectory page: ${result.pagePath}`,
    `  open rendered:     ${result.openRendered}`,
    `  deferred rendered: ${result.deferredRendered}`,
    `  closed rendered:   ${result.closedRendered}`,
    `  top bottleneck:    ${result.topBottleneckId ?? 'none'}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatTrajectoryExportV02Text(result: Extract<ExportTrajectoryV02Result, { readonly ok: true }>): string {
  const lines = [
    `site trajectory export-v02: ${result.ntPath}`,
    `  catalog entry:  ${result.catalogPath}`,
    `  work items:     ${result.workItems} (truncated: ${result.truncatedItems})`,
    `  outcomes:       ${result.outcomes}`,
    `  relations:      ${result.relations}`,
    `  triples:        ${result.triples}`,
    `  coverage:       ${result.coverage}`,
    `  digest:         ${result.catalogEntry.digest}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatOrreryRecordText(result: Extract<RecordOrreryResult, { readonly ok: true }>): string {
  const r = result.record;
  const readSources = r.sources.filter((s) => s.status === 'read' || s.status === 'partial').length;
  const totalStr = r.coverage.total === null ? 'unknown' : String(r.coverage.total);
  const lines = [
    `site orrery record (${result.mode}): ${result.dataPath}`,
    `  headline [${r.headline.label}]: ${r.headline.text}`,
    `  parts:         ${r.entities.length} (total: ${totalStr})`,
    `  links:         ${r.links.length}`,
    `  unknowns:      ${r.unknowns.length}`,
    `  sources:       ${readSources} read/partial / ${r.sources.length} checked`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatOrreryLinkText(result: Extract<LinkOrreryResult, { readonly ok: true }>): string {
  const lines = [
    `site orrery link: ${result.dataPath}`,
    `  realizes links:   ${result.linkedRealizes}`,
    `  depends-on kept:  ${result.preservedDependsOn}`,
    `  total links:      ${result.record.links.length}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatOrreryPageText(result: OrreryPageResult): string {
  const lines = [
    `site orrery page: ${result.pagePath}`,
    `  parts rendered:   ${result.partsRendered}`,
    `  map groups:       ${result.mapGroupsRendered}`,
    `  incoming touches: ${result.incomingTouches}`,
  ];
  return `${lines.join('\n')}\n`;
}

function formatDiffText(result: Extract<DiffSitesResult, { readonly ok: true }>): string {
  const revA = result.revisionA === null ? 'none (folder)' : result.revisionA.slice(0, 12);
  const revB = result.revisionB === null ? 'none (folder)' : result.revisionB.slice(0, 12);
  const uncommittedStr =
    result.uncommittedDelta !== null
      ? `${result.uncommittedDelta >= 0 ? '+' : ''}${result.uncommittedDelta}`
      : result.projectA.kind === 'git' || result.projectB.kind === 'git'
        ? 'unknown'
        : 'n/a';
  const lines = [
    `site diff: ${result.outA} -> ${result.outB}`,
    `  same project:  ${result.sameProject ? 'yes' : `no (${result.projectA.name} vs ${result.projectB.name})`}`,
    `  revisions:     ${revA} -> ${revB}`,
    `  capturedAt:    ${result.capturedAtA} -> ${result.capturedAtB}`,
    `  uncommitted:   ${uncommittedStr}`,
    `  behindRemote:  ${String(result.behindRemote.before ?? 'n/a')} -> ${String(result.behindRemote.after ?? 'n/a')} (delta: ${String(result.behindRemote.delta ?? 'n/a')})`,
  ];
  for (const name of ['polaris', 'orrery', 'trajectory'] as const) {
    const s = result.surfaces[name];
    const extras: string[] = [];
    if (s.headlineChanged) extras.push('headline changed');
    if (s.coverageChanged) extras.push('coverage changed');
    if (s.sourceStatusChanges.length > 0) extras.push(`${s.sourceStatusChanges.length} source status change(s)`);
    const extraSuffix = extras.length > 0 ? ` [${extras.join(', ')}]` : '';
    lines.push(
      `  ${name.padEnd(11)} +${s.added.length} -${s.removed.length} ~${s.changed.length} entities · +${s.addedLinks.length} -${s.removedLinks.length} ~${s.changedLinks.length} links${extraSuffix}`,
    );
  }
  for (const gap of result.gaps) {
    const delta =
      typeof gap.countDelta === 'number'
        ? `${gap.countDelta >= 0 ? '+' : ''}${gap.countDelta}`
        : 'unknown';
    lines.push(
      `  gap ${gap.key}: ${String(gap.beforeCount)}/${String(gap.beforeTotal)} -> ${String(gap.afterCount)}/${String(gap.afterTotal)} (delta: ${delta})`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function formatRunText(result: Extract<RunSiteResult, { readonly ok: true }>): string {
  const rev = result.capture.revision ?? 'none (plain folder)';
  const lines = [
    `site run: ${result.indexPath}`,
    `  project:      ${result.capture.project.name} (${result.capture.project.kind})`,
    `  revision:     ${rev}`,
    `  orrery mode:  ${result.orreryMode}`,
    `  headline [${result.join.headline.label}]: ${result.join.headline.text}`,
    ...result.join.gaps.map((gap) => `  gap ${gap.key}: ${String(gap.count)}/${String(gap.total)}`),
    `  checks:       ${result.check.checks.filter((c) => c.passed).length}/${result.check.checks.length} passed`,
  ];
  return `${lines.join('\n')}\n`;
}

type SubcommandHandler = (rest: readonly string[], io: SiteCliIo) => Promise<number>;

function dispatchGroup(
  groupName: string,
  usage: string,
  args: readonly string[],
  io: SiteCliIo,
  handlers: ReadonlyMap<string, SubcommandHandler>,
): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(usage);
    return Promise.resolve(0);
  }
  const handler = handlers.get(sub);
  if (handler === undefined) {
    const safeMsg = sanitizeErrorOutput(
      `syzygy site ${groupName}: unknown subcommand ${JSON.stringify(sub)}`,
      `syzygy site ${groupName}: unknown subcommand (withheld by SEC-5)`,
    );
    io.stderr(`${safeMsg}\n\n${usage}`);
    return Promise.resolve(2);
  }
  return handler(rest, io);
}

const handlePolaris = (args: readonly string[], io: SiteCliIo): Promise<number> =>
  dispatchGroup(
    'polaris',
    POLARIS_USAGE,
    args,
    io,
    new Map<string, SubcommandHandler>([
      [
        'record',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'polaris record',
            usage: POLARIS_RECORD_USAGE,
            valued: ['--out'],
            booleans: ['--json'],
            positionalsCount: 1,
            requiredValues: ['--out'],
            requiresHint: '<project> and --out <dir>',
            execute: (p) => recordPolaris(p.positionals[0]!, p.values.get('--out')!),
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatPolarisRecordText(r as Extract<RecordPolarisResult, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
      [
        'page',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'polaris page',
            usage: POLARIS_PAGE_USAGE,
            valued: [],
            booleans: ['--json'],
            positionalsCount: 1,
            requiresHint: '<out>',
            execute: (p) => renderPolarisPage(p.positionals[0]!),
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatPolarisPageText(r as PolarisPageResult),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) =>
              r.ok
                ? r.readerQuestions.passed
                  ? 0
                  : 1
                : ((r as { readonly exitCode?: number }).exitCode ?? 1),
          }),
      ],
    ]),
  );

const handleOrrery = (args: readonly string[], io: SiteCliIo): Promise<number> =>
  dispatchGroup(
    'orrery',
    ORRERY_USAGE,
    args,
    io,
    new Map<string, SubcommandHandler>([
      [
        'record',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'orrery record',
            usage: ORRERY_RECORD_USAGE,
            valued: ['--out', '--snapshot'],
            booleans: ['--json'],
            positionalsCount: 1,
            requiredValues: ['--out'],
            requiresHint: '<project> and --out <dir>',
            execute: (p) => {
              const options: RecordOrreryOptions = { snapshotFile: p.values.get('--snapshot') };
              return recordOrrery(p.positionals[0]!, p.values.get('--out')!, options);
            },
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatOrreryRecordText(r as Extract<RecordOrreryResult, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
      [
        'link',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'orrery link',
            usage: ORRERY_LINK_USAGE,
            valued: ['--out', '--snapshot'],
            booleans: ['--json'],
            positionalsCount: 1,
            requiredValues: ['--out'],
            requiresHint: '<project> and --out <dir>',
            execute: (p) => {
              const options: LinkOrreryOptions = { snapshotFile: p.values.get('--snapshot') };
              return linkOrrery(p.positionals[0]!, p.values.get('--out')!, options);
            },
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatOrreryLinkText(r as Extract<LinkOrreryResult, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
      [
        'page',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'orrery page',
            usage: ORRERY_PAGE_USAGE,
            valued: [],
            booleans: ['--json'],
            positionalsCount: 1,
            requiresHint: '<out>',
            execute: (p) => renderOrreryPage(p.positionals[0]!),
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatOrreryPageText(r as OrreryPageResult),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : ((r as { readonly exitCode?: number }).exitCode ?? 1)),
          }),
      ],
    ]),
  );

const handleTrajectory = (args: readonly string[], io: SiteCliIo): Promise<number> =>
  dispatchGroup(
    'trajectory',
    TRAJECTORY_USAGE,
    args,
    io,
    new Map<string, SubcommandHandler>([
      [
        'record',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'trajectory record',
            usage: TRAJECTORY_RECORD_USAGE,
            valued: ['--out', '--beads-file', '--gh-issues-file', '--gh-prs-file', '--closed-days'],
            booleans: ['--no-live-trackers', '--json'],
            positionalsCount: 1,
            requiredValues: ['--out'],
            requiresHint: '<project> and --out <dir>',
            validate: (p) => {
              const parsed = parseClosedDays(p.values.get('--closed-days'));
              return parsed.ok ? null : parsed.error;
            },
            execute: (p) => {
              const cd = parseClosedDays(p.values.get('--closed-days'));
              const options: RecordTrajectoryOptions = {
                beadsFile: p.values.get('--beads-file'),
                ghIssuesFile: p.values.get('--gh-issues-file'),
                ghPrsFile: p.values.get('--gh-prs-file'),
                noLiveTrackers: p.flags.has('--no-live-trackers'),
                closedDays: cd.ok ? cd.value : undefined,
              };
              return recordTrajectory(p.positionals[0]!, p.values.get('--out')!, options);
            },
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatTrajectoryRecordText(r as Extract<RecordTrajectoryResult, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
      [
        'link',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'trajectory link',
            usage: TRAJECTORY_LINK_USAGE,
            valued: ['--out'],
            booleans: ['--json'],
            positionalsCount: 1,
            requiredValues: ['--out'],
            requiresHint: '<project> and --out <dir>',
            execute: (p) => linkTrajectory(p.positionals[0]!, p.values.get('--out')!),
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatTrajectoryLinkText(r as Extract<LinkTrajectoryResult, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
      [
        'page',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'trajectory page',
            usage: TRAJECTORY_PAGE_USAGE,
            valued: [],
            booleans: ['--json'],
            positionalsCount: 1,
            requiresHint: '<out>',
            execute: (p) => renderTrajectoryPage(p.positionals[0]!),
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatTrajectoryPageText(r as TrajectoryPageResult),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : ((r as { readonly exitCode?: number }).exitCode ?? 1)),
          }),
      ],
      [
        'export-v02',
        (rest, innerIo) =>
          runSubcommand(rest, innerIo, {
            name: 'trajectory export-v02',
            usage: TRAJECTORY_EXPORT_V02_USAGE,
            valued: ['--to', '--capture-iri', '--identity'],
            booleans: ['--json'],
            positionalsCount: 1,
            requiredValues: ['--to'],
            requiresHint: '<out> and --to <dir>',
            execute: (p) => {
              const options: ExportTrajectoryV02Options = {
                captureIri: p.values.get('--capture-iri'),
                identity: p.values.get('--identity'),
              };
              return exportTrajectoryV02(p.positionals[0]!, p.values.get('--to')!, options);
            },
            isSuccess: (r) => r.ok,
            formatSuccess: (r) => formatTrajectoryExportV02Text(r as Extract<ExportTrajectoryV02Result, { readonly ok: true }>),
            formatError: (r) => (r.ok ? '' : r.error),
            exitCode: (r) => (r.ok ? 0 : r.exitCode),
          }),
      ],
    ]),
  );

const TOP_LEVEL_HANDLERS: ReadonlyMap<string, SubcommandHandler> = new Map<string, SubcommandHandler>([
  [
    'launch',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'launch',
        usage: LAUNCH_USAGE,
        valued: ['--out', '--tool', '--provider'],
        booleans: ['--allow-behind', '--allow-folder', '--no-remote', '--json'],
        positionalsCount: 1,
        requiredValues: ['--out'],
        requiresHint: '<project> and --out <dir>',
        execute: (p) => {
          const options: LaunchOptions = {
            project: p.positionals[0]!,
            out: p.values.get('--out')!,
            tool: p.values.get('--tool'),
            provider: p.values.get('--provider'),
            allowBehind: p.flags.has('--allow-behind'),
            allowFolder: p.flags.has('--allow-folder'),
            noRemote: p.flags.has('--no-remote'),
          };
          return launchSite(options);
        },
        isSuccess: (r) => r.ok,
        formatSuccess: (r) => formatLaunchText(r as Extract<LaunchResult, { readonly ok: true }>),
        formatError: (r) => (r.ok ? '' : `refused (${r.code}): ${r.message}`),
        exitCode: (r) => (r.ok ? 0 : r.exitCode),
      }),
  ],
  ['polaris', handlePolaris],
  ['orrery', handleOrrery],
  ['trajectory', handleTrajectory],
  [
    'join',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'join',
        usage: JOIN_USAGE,
        valued: [],
        booleans: ['--json'],
        positionalsCount: 1,
        requiresHint: '<out>',
        execute: (p) => joinSite(p.positionals[0]!),
        isSuccess: (r) => r.ok,
        formatSuccess: (r) => formatJoinText(r as JoinResult),
        formatError: (r) => (r.ok ? '' : r.error),
        exitCode: (r) => (r.ok ? 0 : (r.exitCode ?? 1)),
      }),
  ],
  [
    'check',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'check',
        usage: CHECK_USAGE,
        valued: [],
        booleans: ['--json'],
        positionalsCount: 1,
        requiresHint: '<out>',
        execute: (p) => checkSite(p.positionals[0]!),
        isSuccess: () => true,
        formatSuccess: (r) => formatCheckText(r),
        exitCode: (r) => (r.passed ? 0 : 1),
      }),
  ],
  [
    'diff',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'diff',
        usage: DIFF_USAGE,
        valued: [],
        booleans: ['--json'],
        positionalsCount: 2,
        requiresHint: '<outA> and <outB>',
        execute: (p) => diffSites(p.positionals[0]!, p.positionals[1]!),
        isSuccess: (r) => r.ok,
        formatSuccess: (r) => formatDiffText(r as Extract<DiffSitesResult, { readonly ok: true }>),
        formatError: (r) => (r.ok ? '' : r.error),
        exitCode: (r) => (r.ok ? 0 : r.exitCode),
      }),
  ],
  [
    'run',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'run',
        usage: RUN_USAGE,
        valued: [
          '--out',
          '--tool',
          '--provider',
          '--snapshot',
          '--beads-file',
          '--gh-issues-file',
          '--gh-prs-file',
          '--closed-days',
        ],
        booleans: ['--allow-behind', '--allow-folder', '--no-remote', '--no-live-trackers', '--json'],
        positionalsCount: 1,
        requiredValues: ['--out'],
        requiresHint: '<project> and --out <dir>',
        validate: (p) => {
          const parsed = parseClosedDays(p.values.get('--closed-days'));
          return parsed.ok ? null : parsed.error;
        },
        execute: (p) => {
          const cd = parseClosedDays(p.values.get('--closed-days'));
          const options: RunSiteOptions = {
            project: p.positionals[0]!,
            out: p.values.get('--out')!,
            tool: p.values.get('--tool'),
            provider: p.values.get('--provider'),
            allowBehind: p.flags.has('--allow-behind'),
            allowFolder: p.flags.has('--allow-folder'),
            noRemote: p.flags.has('--no-remote'),
            snapshotFile: p.values.get('--snapshot'),
            beadsFile: p.values.get('--beads-file'),
            ghIssuesFile: p.values.get('--gh-issues-file'),
            ghPrsFile: p.values.get('--gh-prs-file'),
            noLiveTrackers: p.flags.has('--no-live-trackers'),
            closedDays: cd.ok ? cd.value : undefined,
          };
          return runSite(options);
        },
        isSuccess: (r) => r.ok,
        formatSuccess: (r) => formatRunText(r as Extract<RunSiteResult, { readonly ok: true }>),
        formatError: (r) => (r.ok ? '' : `failed at stage ${r.stage}: ${r.error}`),
        exitCode: (r) => (r.ok ? 0 : r.exitCode),
      }),
  ],
  [
    'providers',
    (rest, io) =>
      runSubcommand(rest, io, {
        name: 'providers',
        usage: PROVIDERS_USAGE,
        valued: ['--root'],
        booleans: ['--json'],
        positionalsCount: 0,
        requiresHint: 'no positional arguments',
        execute: (p) => inspectProviders(p.values.get('--root') ?? process.cwd()),
        isSuccess: (r) => r.ok,
        formatSuccess: (r) => formatProvidersText(r as Extract<ProvidersInspection, { readonly ok: true }>),
        formatError: (r) => (r.ok ? '' : r.error),
      }),
  ],
]);

/** Dispatch `syzygy site <subcommand> ...` and return the process exit code. */
export async function runSiteCli(args: readonly string[], io: SiteCliIo): Promise<number> {
  try {
    const [sub, ...rest] = args;
    if (sub === undefined || sub === '--help' || sub === '-h') {
      io.stdout(ROOT_USAGE);
      return 0;
    }
    const handler = TOP_LEVEL_HANDLERS.get(sub);
    if (handler === undefined) {
      const safeMsg = sanitizeErrorOutput(
        `syzygy site: unknown subcommand ${JSON.stringify(sub)}`,
        'syzygy site: unknown subcommand (withheld by SEC-5)',
      );
      io.stderr(`${safeMsg}\n\n${ROOT_USAGE}`);
      return 2;
    }
    return await handler(rest, io);
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    io.stderr(`syzygy site: unexpected error: ${sanitizeErrorOutput(rawMsg, 'internal failure')}\n`);
    return 1;
  }
}
