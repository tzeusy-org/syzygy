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
  providers [--root <dir>] [--json]            Inspect surface providers and entry availability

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
  --provider <name>         Model provider written to capture.madeBy.provider (default: unknown)
  --allow-behind            Allow launch when HEAD is behind remote default branch
  --allow-folder            Allow launch on a plain folder without Git version control
  --no-remote               Skip remote comparison (sets behindRemote to "unknown")
  --snapshot <path>         Consume a map-snapshot/1.0 JSON file for Orrery record and link
  --beads-file <path>       Read Beads JSON issues from file instead of running bd
  --gh-issues-file <path>   Read GitHub issues JSON from file instead of running gh
  --gh-prs-file <path>      Read GitHub pull requests JSON from file instead of running gh
  --no-live-trackers        Skip live bd/gh tracker commands
  --closed-days <n>         Include closed work items closed within N days before capture (default: 30)
  --json                    Emit structured JSON output
  --help, -h                Print this usage and exit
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

function formatLaunchText(result: Extract<LaunchResult, { readonly ok: true }>): string {
  const c = result.capture;
  const rev = c.revision ?? 'none (plain folder)';
  const lines = [
    `site launch: ${c.project.name} (${c.project.kind})`,
    `  project:      ${c.project.path}`,
    `  revision:     ${rev}`,
    `  uncommitted:  ${c.uncommitted === null ? 'n/a' : String(c.uncommitted)}`,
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
  return [
    ...result.checks.map(formatCheckItem),
    `site check: ${result.checks.length} checks, ${passedCount} passed, ${failedCount} failed`,
  ].join('\n') + '\n';
}

function formatProvidersText(result: Extract<ProvidersInspection, { readonly ok: true }>): string {
  const lines = [`providers (${result.providersFile}):`];
  for (const s of result.surfaces) {
    const availability = s.entry === null ? 'none' : s.entryAvailable ? 'available' : 'missing';
    const stages = s.stages.length > 0 ? ` stages=[${s.stages.join(',')}]` : '';
    lines.push(`  ${s.surface.padEnd(11)} mode=${s.mode.padEnd(10)} entry=${availability.padEnd(9)}${stages} ${s.entry ?? '—'}`);
    if (s.supplements && s.supplements.length > 0) {
      for (const sup of s.supplements) {
        const supAvail = sup.entry === null ? 'none' : sup.entryAvailable ? 'available' : 'missing';
        const opt = sup.optIn ? ' opt-in' : '';
        lines.push(`    + supplement ${sup.name}: mode=${sup.mode} entry=${supAvail}${opt} target=${sup.targetDir ?? '—'}`);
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

async function handlePolarisRecord(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(args, ['--out'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site polaris record: ${parsedRes.error}\n\n${POLARIS_RECORD_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(POLARIS_RECORD_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site polaris record: requires <project> and --out <dir>\n\n${POLARIS_RECORD_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = await recordPolaris(parsed.positionals[0]!, out);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site polaris record: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatPolarisRecordText(result));
  return 0;
}

function handlePolarisPage(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site polaris page: ${parsedRes.error}\n\n${POLARIS_PAGE_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(POLARIS_PAGE_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 1) {
    io.stderr(`syzygy site polaris page: requires <out>\n\n${POLARIS_PAGE_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = renderPolarisPage(parsed.positionals[0]!);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site polaris page: ${result.error}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatPolarisPageText(result));
  return result.readerQuestions.passed ? 0 : 1;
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

async function handleTrajectoryRecord(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(
    args,
    ['--out', '--beads-file', '--gh-issues-file', '--gh-prs-file', '--closed-days'],
    ['--no-live-trackers', '--json'],
  );
  if (!parsedRes.ok) {
    io.stderr(`syzygy site trajectory record: ${parsedRes.error}\n\n${TRAJECTORY_RECORD_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(TRAJECTORY_RECORD_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site trajectory record: requires <project> and --out <dir>\n\n${TRAJECTORY_RECORD_USAGE}`);
    return 2;
  }
  let closedDays: number | undefined;
  const closedDaysRaw = parsed.values.get('--closed-days');
  if (closedDaysRaw !== undefined) {
    if (!/^\d+(?:\.\d+)?$/u.test(closedDaysRaw)) {
      io.stderr(`syzygy site trajectory record: invalid --closed-days value ${JSON.stringify(closedDaysRaw)}\n\n${TRAJECTORY_RECORD_USAGE}`);
      return 2;
    }
    closedDays = Number(closedDaysRaw);
  }
  const json = parsed.flags.has('--json');
  const options: RecordTrajectoryOptions = {
    beadsFile: parsed.values.get('--beads-file'),
    ghIssuesFile: parsed.values.get('--gh-issues-file'),
    ghPrsFile: parsed.values.get('--gh-prs-file'),
    noLiveTrackers: parsed.flags.has('--no-live-trackers'),
    closedDays,
  };
  const result = await recordTrajectory(parsed.positionals[0]!, out, options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site trajectory record: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatTrajectoryRecordText(result));
  return 0;
}

async function handleTrajectoryLink(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(args, ['--out'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site trajectory link: ${parsedRes.error}\n\n${TRAJECTORY_LINK_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(TRAJECTORY_LINK_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site trajectory link: requires <project> and --out <dir>\n\n${TRAJECTORY_LINK_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = await linkTrajectory(parsed.positionals[0]!, out);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site trajectory link: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatTrajectoryLinkText(result));
  return 0;
}

function handleTrajectoryPage(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site trajectory page: ${parsedRes.error}\n\n${TRAJECTORY_PAGE_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(TRAJECTORY_PAGE_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 1) {
    io.stderr(`syzygy site trajectory page: requires <out>\n\n${TRAJECTORY_PAGE_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = renderTrajectoryPage(parsed.positionals[0]!);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site trajectory page: ${result.error}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatTrajectoryPageText(result));
  return 0;
}

function handleTrajectoryExportV02(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, ['--to', '--capture-iri', '--identity'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site trajectory export-v02: ${parsedRes.error}\n\n${TRAJECTORY_EXPORT_V02_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(TRAJECTORY_EXPORT_V02_USAGE);
    return 0;
  }
  const to = parsed.values.get('--to');
  if (parsed.positionals.length !== 1 || to === undefined) {
    io.stderr(`syzygy site trajectory export-v02: requires <out> and --to <dir>\n\n${TRAJECTORY_EXPORT_V02_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const options: ExportTrajectoryV02Options = {
    captureIri: parsed.values.get('--capture-iri'),
    identity: parsed.values.get('--identity'),
  };
  const result = exportTrajectoryV02(parsed.positionals[0]!, to, options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site trajectory export-v02: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatTrajectoryExportV02Text(result));
  return 0;
}

async function handleTrajectory(args: readonly string[], io: SiteCliIo): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(TRAJECTORY_USAGE);
    return 0;
  }
  if (sub === 'record') return handleTrajectoryRecord(rest, io);
  if (sub === 'link') return handleTrajectoryLink(rest, io);
  if (sub === 'page') return handleTrajectoryPage(rest, io);
  if (sub === 'export-v02') return handleTrajectoryExportV02(rest, io);
  io.stderr(`syzygy site trajectory: unknown subcommand ${JSON.stringify(sub)}\n\n${TRAJECTORY_USAGE}`);
  return 2;
}

async function handlePolaris(args: readonly string[], io: SiteCliIo): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(POLARIS_USAGE);
    return 0;
  }
  if (sub === 'record') return handlePolarisRecord(rest, io);
  if (sub === 'page') return handlePolarisPage(rest, io);
  io.stderr(`syzygy site polaris: unknown subcommand ${JSON.stringify(sub)}\n\n${POLARIS_USAGE}`);
  return 2;
}

async function handleLaunch(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(
    args,
    ['--out', '--tool', '--provider'],
    ['--allow-behind', '--allow-folder', '--no-remote', '--json'],
  );
  if (!parsedRes.ok) {
    io.stderr(`syzygy site launch: ${parsedRes.error}\n\n${LAUNCH_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(LAUNCH_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site launch: requires <project> and --out <dir>\n\n${LAUNCH_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const options: LaunchOptions = {
    project: parsed.positionals[0]!,
    out,
    tool: parsed.values.get('--tool'),
    provider: parsed.values.get('--provider'),
    allowBehind: parsed.flags.has('--allow-behind'),
    allowFolder: parsed.flags.has('--allow-folder'),
    noRemote: parsed.flags.has('--no-remote'),
  };
  const result = await launchSite(options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site launch: refused (${result.code}): ${result.message}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatLaunchText(result));
  return 0;
}

function handleJoin(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site join: ${parsedRes.error}\n\n${JOIN_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(JOIN_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 1) {
    io.stderr(`syzygy site join: requires <out>\n\n${JOIN_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = joinSite(parsed.positionals[0]!);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site join: ${result.error}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatJoinText(result));
  return 0;
}

function handleCheck(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site check: ${parsedRes.error}\n\n${CHECK_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(CHECK_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 1) {
    io.stderr(`syzygy site check: requires <out>\n\n${CHECK_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = checkSite(parsed.positionals[0]!);
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatCheckText(result));
  return result.passed ? 0 : 1;
}

function handleProviders(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, ['--root'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site providers: ${parsedRes.error}\n\n${PROVIDERS_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(PROVIDERS_USAGE);
    return 0;
  }
  if (parsed.positionals.length > 0) {
    io.stderr(`syzygy site providers: unexpected argument ${parsed.positionals[0]}\n\n${PROVIDERS_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const root = parsed.values.get('--root') ?? process.cwd();
  const result = inspectProviders(root);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site providers: ${result.error}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatProvidersText(result));
  return 0;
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
  const lines = [
    `site diff: ${result.outA} -> ${result.outB}`,
    `  same project:  ${result.sameProject ? 'yes' : `no (${result.projectA.name} vs ${result.projectB.name})`}`,
    `  revisions:     ${revA} -> ${revB}`,
    `  capturedAt:    ${result.capturedAtA} -> ${result.capturedAtB}`,
    `  uncommitted:   ${result.uncommittedDelta === null ? 'n/a' : `${result.uncommittedDelta >= 0 ? '+' : ''}${result.uncommittedDelta}`}`,
    `  behindRemote:  ${String(result.behindRemote.before ?? 'n/a')} -> ${String(result.behindRemote.after ?? 'n/a')} (delta: ${String(result.behindRemote.delta ?? 'n/a')})`,
  ];
  for (const name of ['polaris', 'orrery', 'trajectory'] as const) {
    const s = result.surfaces[name];
    lines.push(
      `  ${name.padEnd(11)} +${s.added.length} -${s.removed.length} ~${s.changed.length} entities · +${s.addedLinks.length} -${s.removedLinks.length} ~${s.changedLinks.length} links`,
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

async function handleOrreryRecord(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(args, ['--out', '--snapshot'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site orrery record: ${parsedRes.error}\n\n${ORRERY_RECORD_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(ORRERY_RECORD_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site orrery record: requires <project> and --out <dir>\n\n${ORRERY_RECORD_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const options: RecordOrreryOptions = {
    snapshotFile: parsed.values.get('--snapshot'),
  };
  const result = await recordOrrery(parsed.positionals[0]!, out, options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site orrery record: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatOrreryRecordText(result));
  return 0;
}

async function handleOrreryLink(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(args, ['--out', '--snapshot'], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site orrery link: ${parsedRes.error}\n\n${ORRERY_LINK_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(ORRERY_LINK_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site orrery link: requires <project> and --out <dir>\n\n${ORRERY_LINK_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const options: LinkOrreryOptions = {
    snapshotFile: parsed.values.get('--snapshot'),
  };
  const result = await linkOrrery(parsed.positionals[0]!, out, options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site orrery link: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatOrreryLinkText(result));
  return 0;
}

function handleOrreryPage(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site orrery page: ${parsedRes.error}\n\n${ORRERY_PAGE_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(ORRERY_PAGE_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 1) {
    io.stderr(`syzygy site orrery page: requires <out>\n\n${ORRERY_PAGE_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = renderOrreryPage(parsed.positionals[0]!);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site orrery page: ${result.error}\n`);
    return 1;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatOrreryPageText(result));
  return 0;
}

async function handleOrrery(args: readonly string[], io: SiteCliIo): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(ORRERY_USAGE);
    return 0;
  }
  if (sub === 'record') return handleOrreryRecord(rest, io);
  if (sub === 'link') return handleOrreryLink(rest, io);
  if (sub === 'page') return handleOrreryPage(rest, io);
  io.stderr(`syzygy site orrery: unknown subcommand ${JSON.stringify(sub)}\n\n${ORRERY_USAGE}`);
  return 2;
}

function handleDiff(args: readonly string[], io: SiteCliIo): number {
  const parsedRes = parseSubcommandArgs(args, [], ['--json']);
  if (!parsedRes.ok) {
    io.stderr(`syzygy site diff: ${parsedRes.error}\n\n${DIFF_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(DIFF_USAGE);
    return 0;
  }
  if (parsed.positionals.length !== 2) {
    io.stderr(`syzygy site diff: requires <outA> and <outB>\n\n${DIFF_USAGE}`);
    return 2;
  }
  const json = parsed.flags.has('--json');
  const result = diffSites(parsed.positionals[0]!, parsed.positionals[1]!);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site diff: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatDiffText(result));
  return 0;
}

async function handleRun(args: readonly string[], io: SiteCliIo): Promise<number> {
  const parsedRes = parseSubcommandArgs(
    args,
    [
      '--out',
      '--tool',
      '--provider',
      '--snapshot',
      '--beads-file',
      '--gh-issues-file',
      '--gh-prs-file',
      '--closed-days',
    ],
    ['--allow-behind', '--allow-folder', '--no-remote', '--no-live-trackers', '--json'],
  );
  if (!parsedRes.ok) {
    io.stderr(`syzygy site run: ${parsedRes.error}\n\n${RUN_USAGE}`);
    return 2;
  }
  const { parsed } = parsedRes;
  if (parsed.help) {
    io.stdout(RUN_USAGE);
    return 0;
  }
  const out = parsed.values.get('--out');
  if (parsed.positionals.length !== 1 || out === undefined) {
    io.stderr(`syzygy site run: requires <project> and --out <dir>\n\n${RUN_USAGE}`);
    return 2;
  }
  let closedDays: number | undefined;
  const closedDaysRaw = parsed.values.get('--closed-days');
  if (closedDaysRaw !== undefined) {
    if (!/^\d+(?:\.\d+)?$/u.test(closedDaysRaw)) {
      io.stderr(`syzygy site run: invalid --closed-days value ${JSON.stringify(closedDaysRaw)}\n\n${RUN_USAGE}`);
      return 2;
    }
    closedDays = Number(closedDaysRaw);
  }
  const json = parsed.flags.has('--json');
  const options: RunSiteOptions = {
    project: parsed.positionals[0]!,
    out,
    tool: parsed.values.get('--tool'),
    provider: parsed.values.get('--provider'),
    allowBehind: parsed.flags.has('--allow-behind'),
    allowFolder: parsed.flags.has('--allow-folder'),
    noRemote: parsed.flags.has('--no-remote'),
    snapshotFile: parsed.values.get('--snapshot'),
    beadsFile: parsed.values.get('--beads-file'),
    ghIssuesFile: parsed.values.get('--gh-issues-file'),
    ghPrsFile: parsed.values.get('--gh-prs-file'),
    noLiveTrackers: parsed.flags.has('--no-live-trackers'),
    closedDays,
  };
  const result = await runSite(options);
  if (!result.ok) {
    if (json) io.stdout(`${JSON.stringify(result, null, 2)}\n`);
    io.stderr(`syzygy site run: failed at stage ${result.stage}: ${result.error}\n`);
    return result.exitCode;
  }
  io.stdout(json ? `${JSON.stringify(result, null, 2)}\n` : formatRunText(result));
  return 0;
}

/** Dispatch `syzygy site <subcommand> ...` and return the process exit code. */
export async function runSiteCli(args: readonly string[], io: SiteCliIo): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(ROOT_USAGE);
    return 0;
  }
  if (sub === 'launch') return handleLaunch(rest, io);
  if (sub === 'polaris') return handlePolaris(rest, io);
  if (sub === 'orrery') return handleOrrery(rest, io);
  if (sub === 'trajectory') return handleTrajectory(rest, io);
  if (sub === 'join') return handleJoin(rest, io);
  if (sub === 'check') return handleCheck(rest, io);
  if (sub === 'diff') return handleDiff(rest, io);
  if (sub === 'run') return handleRun(rest, io);
  if (sub === 'providers') return handleProviders(rest, io);
  io.stderr(`syzygy site: unknown subcommand ${JSON.stringify(sub)}\n\n${ROOT_USAGE}`);
  return 2;
}
