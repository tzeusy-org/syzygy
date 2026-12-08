// `syzygy explain`, the composition root of polaris-explanation 0.2.0 (`design.md`, "The command"): a batch command that reads its
// inputs, runs once and exits. It asks no question and takes no consent. The pure core (@syzygy/polaris-explanation) decides;
// this module reads the clone's objects, the declaration and the recipe, writes the output directory and reads the clock.
//
// This version is milestone 1's first package (syzygy-x0j4.4.1: tasks 1.0, 1.1, 1.14, 1.15). A run prepares the source and
// stops: it pins the commit, screens each file through the policy seam, records the admitted set and the exclusions, writes the
// site's source page and the manifest, and closes the run record. The steps that send, author, publish and check arrive with the
// packages that follow. Until the screening policy is wired in (task 1.2, syzygy-x0j4.4.2) the production policy loader reports
// the policy unreadable, so a run stops before it reads any source (PEX-REQ-002), and nothing of the subject is admitted.
//
// Exit status: 0 when a run stops with any of the five stop reasons (it prints the reason, and the run record's digest as its
// last line); 2 on a refused start, which creates nothing; 1 on the command's own fault, which leaves the record incomplete.
import { readFile, readdir, rename, writeFile, mkdir } from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  SOURCE_PAGE,
  closeUnreached,
  openRunRecord,
  prepareSource,
  readDeclaration,
  recipeIdentity,
  renderManifest,
  renderSourcePage,
  serializeRunRecord,
  stopRunRecord,
  stopWithoutLoop,
  unknownBecause,
  type DeclarationReading,
  type RecipeFile,
  type RunRecord,
  type SourceScreen,
} from '@syzygy/polaris-explanation';
import { isArgvFault, readArgv } from '../argv.js';
import { resolvePathIntent } from '../path-intent.js';
import { readPinnedTree, resolvePin } from './git-source.js';
import { isWithin, judgeOutputDirectory } from './output-directory.js';

export interface ExplainIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

export type PolicyLoad = { readonly screen: SourceScreen } | { readonly unreadable: string };

export interface ExplainDependencies {
  /** The clock: the one instant source of a run. */
  readonly now: () => string;
  /** The screening policy declared under SEC-5, or why it cannot be read (PEX-REQ-002). */
  readonly loadScreeningPolicy: () => Promise<PolicyLoad>;
  /** The recipe shipped in the package, used when `--recipe` is not given. */
  readonly defaultRecipe: string;
}

export function productionDependencies(): ExplainDependencies {
  return {
    now: () => new Date().toISOString(),
    loadScreeningPolicy: async () => ({
      unreadable: 'no screening policy is wired into the explain command yet; it arrives with task 1.2 (syzygy-x0j4.4.2, PEX-REQ-002)',
    }),
    defaultRecipe: fileURLToPath(new URL('../../../../packages/polaris-explanation/recipe/', import.meta.url)),
  };
}

const USAGE = `syzygy explain — explain one repository at one pinned commit (polaris-explanation 0.2.0)

Usage: node apps/syzygy/dist/main.js explain --repo <path> --commit <revision> --out <dir>
         --declaration <file> --budget <number> [--budget-measure <name>] [--recipe <dir>] [--stand-in <dir>]

  --repo <path>            a local clone; nothing is fetched or cloned
  --commit <revision>      resolved in that clone to exactly one commit, the pin
  --out <dir>              the output directory: absent or empty, outside every repository, one per run
  --declaration <file>     the run's declaration of providers and content classes, outside the output directory
  --budget <number>        the run's budget, in one usage measure
  --budget-measure <name>  that measure (default: output-tokens)
  --recipe <dir>           the recipe (default: the one shipped in packages/polaris-explanation)
  --stand-in <dir>         recorded session results used in place of real sessions
  --help                   print this usage and exit
`;

const MEASURE = /^[a-z][a-z0-9-]{0,63}$/u;
const REQUIRED = ['--repo', '--commit', '--out', '--declaration', '--budget'] as const;

interface Inputs {
  readonly repo: string;
  readonly revision: string;
  readonly out: string;
  readonly declaration: string;
  readonly budget: { readonly limit: number; readonly measure: string };
  readonly recipe: string;
  readonly standIn: string | null;
}

type Parsed = { readonly inputs: Inputs } | { readonly help: true } | { readonly refused: string };

function parseInputs(args: readonly string[], defaultRecipe: string): Parsed {
  const read = readArgv(args, {
    valued: ['--repo', '--commit', '--out', '--declaration', '--budget', '--budget-measure', '--recipe', '--stand-in'],
    stopAt: ['--help', '-h'],
    dashValue: 'refuse',
    repeat: 'refuse',
    positionals: false,
  });
  if (isArgvFault(read)) {
    const why = read.fault === 'missing-value' ? 'requires a value' : read.fault === 'repeated' ? 'is given twice' : 'is not an argument of explain';
    return { refused: `${read.arg} ${why}` };
  }
  if (read.stoppedAt !== undefined) return { help: true };
  const missing = REQUIRED.filter((name) => !read.values.has(name));
  if (missing.length > 0) return { refused: `missing ${missing.join(', ')}` };
  const value = (name: string): string => read.values.get(name)!;
  const budgetText = value('--budget');
  const limit = Number(budgetText);
  if (!/^[0-9]+(?:\.[0-9]+)?$/u.test(budgetText) || !(limit > 0) || !Number.isFinite(limit)) return { refused: `--budget must be a positive number; got ${JSON.stringify(budgetText)}` };
  const measure = read.values.get('--budget-measure') ?? 'output-tokens';
  if (!MEASURE.test(measure)) return { refused: `--budget-measure must be a lowercase measure name; got ${JSON.stringify(measure)}` };
  const standIn = read.values.get('--stand-in');
  return {
    inputs: {
      repo: path.resolve(value('--repo')),
      revision: value('--commit'),
      out: value('--out'),
      declaration: path.resolve(value('--declaration')),
      budget: { limit, measure },
      recipe: path.resolve(read.values.get('--recipe') ?? defaultRecipe),
      standIn: standIn === undefined ? null : path.resolve(standIn),
    },
  };
}

const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Writes a file of the output directory whole: to a sibling name first, then renamed over, so a reader never sees half of it. */
async function writeWhole(file: string, text: string): Promise<void> {
  const partial = `${file}.partial`;
  await writeFile(partial, text, { flag: 'w' });
  await rename(partial, file);
}

/** Every file under the recipe directory, or why the recipe cannot be read. */
async function readRecipe(directory: string): Promise<readonly RecipeFile[] | { readonly unreadable: string }> {
  let names: string[];
  try {
    names = await readdir(directory, { recursive: true, encoding: 'utf8' });
  } catch (cause) {
    return { unreadable: `the recipe directory ${directory} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const files: RecipeFile[] = [];
  for (const name of names.sort()) {
    try {
      files.push({ path: name.split(path.sep).join('/'), bytes: await readFile(path.join(directory, name)) });
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'EISDIR') return { unreadable: `the recipe file ${name} cannot be read` };
    }
  }
  return files;
}

/** The run's declaration as the file holds it now, or why it holds none. The command reads it here at preparation, and again
 * before every send (`design.md`, "The command"), so an operator withdraws a provider by editing the file. */
export async function readDeclarationFile(file: string): Promise<DeclarationReading> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (cause) {
    return { fault: `the declaration ${file} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const reading = readDeclaration(text);
  return 'fault' in reading ? { fault: `the declaration ${file} cannot be used: ${reading.fault}` } : reading;
}

/** Runs `syzygy explain` with `args` (the words after `explain`) and answers its exit status. */
export async function explain(args: readonly string[], io: ExplainIo, deps: ExplainDependencies = productionDependencies()): Promise<number> {
  const parsed = parseInputs(args, deps.defaultRecipe);
  if ('help' in parsed) {
    io.stdout(USAGE);
    return 0;
  }
  if ('refused' in parsed) {
    io.stderr(`syzygy explain: refused to start: ${parsed.refused}\n\n${USAGE}`);
    return 2;
  }
  const inputs = parsed.inputs;

  // The start (PEX-REQ-005): judged before anything is created; a refusal is not a run and leaves no record.
  const verdict = judgeOutputDirectory(inputs.out);
  if (!verdict.accepted) {
    io.stderr(`syzygy explain: refused to start: the output directory ${inputs.out} ${verdict.reason}\n`);
    return 2;
  }
  const out = verdict.realPath;
  const declarationResolution = resolvePathIntent(inputs.declaration);
  if (!declarationResolution.resolved || isWithin(out, declarationResolution.realPath)) {
    io.stderr(`syzygy explain: refused to start: the declaration ${inputs.declaration} must lie outside the output directory ${inputs.out}\n`);
    return 2;
  }

  if (!verdict.exists) {
    try {
      await mkdir(out);
    } catch (cause) {
      io.stderr(`syzygy explain: refused to start: the output directory ${inputs.out} cannot be created (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})\n`);
      return 2;
    }
  }
  const recordFile = path.join(out, 'run-record.json');
  let record: RunRecord = openRunRecord({
    started: deps.now(),
    clone: inputs.repo,
    revision: inputs.revision,
    configuration: {
      output: out,
      declaration: inputs.declaration,
      budget: inputs.budget,
      recipe: inputs.recipe,
      standIn: inputs.standIn,
    },
  });
  const write = async (next: RunRecord): Promise<void> => {
    record = next;
    await writeWhole(recordFile, serializeRunRecord(record));
  };

  try {
    await write(record);
    const blocked = await prepare(inputs, deps, write, () => record, io);
    return await finish(out, recordFile, blocked, deps, () => record, write, io);
  } catch (cause) {
    io.stderr(`syzygy explain: the command failed and the run record stays incomplete: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    return 1;
  }
}

/** Preparation, step by step, each recorded as it completes. Answers why the run is blocked, or nothing when it is not. */
async function prepare(
  inputs: Inputs,
  deps: ExplainDependencies,
  write: (next: RunRecord) => Promise<void>,
  current: () => RunRecord,
  io: ExplainIo,
): Promise<string | undefined> {
  // git's own message can name the clone's path, so it reaches the operator's terminal and never the record or the site.
  const tellOperator = (fault: { readonly detail?: string }): void => {
    if (fault.detail !== undefined && fault.detail !== '') io.stderr(`syzygy explain: git said: ${fault.detail}\n`);
  };
  // The declaration (PEX-REQ-003): read before anything could be sent, and recorded as read.
  const declaration = await readDeclarationFile(inputs.declaration);
  if ('fault' in declaration) {
    await write({ ...current(), declaration: unknownBecause(declaration.fault) });
    return declaration.fault;
  }
  await write({ ...current(), declaration: declaration.declaration });

  const recipe = await readRecipe(inputs.recipe);
  await write({ ...current(), recipe: { identity: 'unreadable' in recipe ? unknownBecause(recipe.unreadable) : recipeIdentity(recipe) } });

  // The policy, before any source is read (PEX-REQ-002).
  const policy = await deps.loadScreeningPolicy();
  if ('unreadable' in policy) {
    await write({ ...current(), screeningPolicy: { identity: unknownBecause(policy.unreadable) } });
    return `the screening policy cannot be read: ${policy.unreadable}`;
  }
  await write({ ...current(), screeningPolicy: { identity: policy.screen.policyIdentity } });

  // The pin (PEX-REQ-001): exactly one commit, recorded before any of its files is read.
  const pin = await resolvePin(inputs.repo, inputs.revision);
  if ('fault' in pin) {
    tellOperator(pin);
    await write({ ...current(), subject: { ...current().subject, commit: unknownBecause(pin.fault) } });
    return pin.fault;
  }
  await write({ ...current(), subject: { ...current().subject, commit: pin.commit } });

  let tree;
  try {
    tree = await readPinnedTree(inputs.repo, pin.commit);
  } catch (cause) {
    tree = { fault: `the subject at ${pin.commit} cannot be read`, detail: cause instanceof Error ? cause.message : String(cause) };
  }
  if ('fault' in tree) {
    tellOperator(tree);
    const unread = unknownBecause(tree.fault);
    await write({ ...current(), admitted: unread, excluded: unread });
    return tree.fault;
  }
  const prepared = prepareSource(tree.files, policy.screen);
  await write({ ...current(), admitted: prepared.admitted, excluded: prepared.excluded });
  return undefined;
}

/** The stop: the site's source page and the manifest written, their digests and the stop recorded, the record's digest printed. */
async function finish(
  out: string,
  recordFile: string,
  blocked: string | undefined,
  deps: ExplainDependencies,
  current: () => RunRecord,
  write: (next: RunRecord) => Promise<void>,
  io: ExplainIo,
): Promise<number> {
  const stop = stopWithoutLoop(blocked);
  const closed = closeUnreached(current(), stop.reason);
  const site = path.join(out, 'site');
  await mkdir(site);
  await writeWhole(path.join(site, SOURCE_PAGE), renderSourcePage(closed));
  const pages: Record<string, string> = {};
  for (const name of (await readdir(site)).sort()) pages[name] = digest(await readFile(path.join(site, name)));
  await writeWhole(path.join(out, 'manifest.json'), renderManifest(closed, pages));
  const files: Record<string, string> = { 'manifest.json': digest(await readFile(path.join(out, 'manifest.json'))) };
  for (const name of Object.keys(pages)) files[`site/${name}`] = pages[name]!;
  await write(stopRunRecord(closed, { reason: stop.reason, detail: stop.detail, instant: deps.now() }, files));
  const recordDigest = digest(await readFile(recordFile));
  io.stdout(`syzygy explain: stopped: ${stop.reason}\n${stop.detail}\nrun record: ${recordFile}\n${recordDigest}\n`);
  return 0;
}
