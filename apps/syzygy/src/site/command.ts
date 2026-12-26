// CLI router for `syzygy site <launch|polaris|join|check|providers|--help>`.
import type { ContractCheckItem, ContractCheckResult } from './contract.js';
import { checkSite } from './check.js';
import { joinSite, type JoinResult } from './join.js';
import { launchSite, type LaunchOptions, type LaunchResult } from './launch.js';
import { recordPolaris, type RecordPolarisResult } from './polaris.js';
import { renderPolarisPage, type PolarisPageResult } from './polaris-page.js';
import { inspectProviders, type ProvidersInspection } from './providers.js';

export interface SiteCliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

const ROOT_USAGE = `syzygy site — platform harness for local three-surface Syzygy sites (contract 1)

Usage: node apps/syzygy/dist/main.js site <subcommand> [options]

Subcommands:
  launch <project> --out <dir> [options]       Pin project, write capture.json and shared assets/
  polaris <record|page> [options]              Extract Polaris goals (record) or render polaris/index.html (page)
  join <out> [--json]                          Build front page index.html and compute four gaps
  check <out> [--json]                         Run all seven site-contract checks
  providers [--root <dir>] [--json]            Inspect surface providers and entry availability

Run \`syzygy site <subcommand> --help\` for subcommand options.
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

/** Dispatch `syzygy site <subcommand> ...` and return the process exit code. */
export async function runSiteCli(args: readonly string[], io: SiteCliIo): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(ROOT_USAGE);
    return 0;
  }
  if (sub === 'launch') return handleLaunch(rest, io);
  if (sub === 'polaris') return handlePolaris(rest, io);
  if (sub === 'join') return handleJoin(rest, io);
  if (sub === 'check') return handleCheck(rest, io);
  if (sub === 'providers') return handleProviders(rest, io);
  io.stderr(`syzygy site: unknown subcommand ${JSON.stringify(sub)}\n\n${ROOT_USAGE}`);
  return 2;
}
