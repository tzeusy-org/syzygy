import {
  BoundedJsonError, parseBoundedJson,
  PROFILE_LABEL_LIMIT, PROFILE_MAX_BYTES, PROFILE_MAX_DEPTH, PROFILE_MAX_FRAMES, PROFILE_MAX_LINES, PROFILE_MODULE_SLOTS,
  type ProfileFormat, type ProfileFrameNode, type ProfileModuleEntry, type ProfileModuleSlot, type ProfileUnit,
} from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { COMMITTED_PROFILE } from './derive-rules.js';

/** Bounded parsers for profile data committed in a repository (REQ-polaris-generation-034 version 2.99, syzygy-ea4w.10):
 * collapsed stacks, pprof text output, and speedscope JSON.
 *
 * Pure and self-contained: enforces strict byte, line, depth, frame-count and label-length caps, refuses malformed inputs with a safe
 * structural reason carrying no unscreened raw input text, and produces a deterministic left-heavy icicle tree with one module-colour
 * slot per module. */

export type ProfileParseFailureReason = 'oversize-input' | 'malformed-input';

export interface ParsedProfile {
  readonly format: ProfileFormat;
  readonly unit: ProfileUnit;
  readonly totalWeight: number;
  readonly maxDepth: number;
  readonly frameCount: number;
  readonly modules: readonly ProfileModuleEntry[];
  readonly frames: readonly ProfileFrameNode[];
}

export type ProfileParseResult =
  | { readonly ok: true; readonly profile: ParsedProfile }
  | { readonly ok: false; readonly reason: ProfileParseFailureReason; readonly detail: string };

const CONTROL = /[\u0000-\u001f\u007f]/u;
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const fail = (reason: ProfileParseFailureReason, detail: string): ProfileParseResult => ({ ok: false, reason, detail });

const PATH_PREFIX_SEGMENTS = new Set(['packages', 'apps', 'src', 'lib', 'libs', 'pkg', 'cmd', 'internal', 'crates', 'modules']);

/** Match a committed repository path to its profile format by its folded basename suffix, or undefined. */
export function profileFormatOf(repositoryPath: string): ProfileFormat | undefined {
  const base = (repositoryPath.slice(repositoryPath.lastIndexOf('/') + 1)).toLowerCase();
  const formats: readonly ProfileFormat[] = ['speedscope-json', 'pprof-text', 'collapsed-stacks'];
  for (const format of formats) {
    for (const suffix of COMMITTED_PROFILE.forms[format]) {
      if (base.length > suffix.length && base.endsWith(suffix)) return format;
    }
  }
  return undefined;
}

/** Deterministic module identifier for one frame, used so colour encodes module identity with one meaning. */
export function moduleOfFrame(frameName: string, file?: string): string {
  if (file !== undefined) {
    const cleaned = file.trim().replace(/^\.\//u, '').replace(/^\/+/u, '');
    if (cleaned.length > 0) {
      const parts = cleaned.split('/').filter((segment) => segment.length > 0 && segment !== '.');
      if (parts.length >= 2 && PATH_PREFIX_SEGMENTS.has(parts[0]!)) return `${parts[0]}/${parts[1]}`;
      if (parts.length >= 2) return parts[0]!;
      if (parts.length === 1) {
        const dot = parts[0]!.lastIndexOf('.');
        return dot > 0 ? parts[0]!.slice(0, dot) : parts[0]!;
      }
    }
  }
  const trimmed = frameName.trim();
  const dblColon = trimmed.indexOf('::');
  if (dblColon > 0) return trimmed.slice(0, dblColon);
  const slash = trimmed.lastIndexOf('/');
  if (slash > 0) {
    const tail = trimmed.slice(slash + 1);
    const dot = tail.indexOf('.');
    const paren = tail.indexOf('(');
    const stop = dot > 0 && (paren === -1 || dot < paren) ? dot : paren > 0 ? paren : tail.length;
    return trimmed.slice(0, slash + 1 + stop);
  }
  const paren = trimmed.indexOf('(');
  const head = paren > 0 ? trimmed.slice(0, paren) : trimmed;
  const dot = head.indexOf('.');
  if (dot > 0) return head.slice(0, dot);
  return head.length > 0 ? head : 'root';
}

function validLabel(value: string): boolean {
  const codePoints = Array.from(value);
  return codePoints.length > 0 && codePoints.length <= PROFILE_LABEL_LIMIT && value.trim().length > 0 && !CONTROL.test(value);
}

function splitBoundedLines(text: string): { readonly ok: true; readonly lines: readonly string[] } | { readonly ok: false; readonly detail: string } {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch !== 10 && ch !== 13) continue;
    lines.push(text.slice(start, i));
    if (lines.length > PROFILE_MAX_LINES) return { ok: false, detail: `profile exceeds the ${PROFILE_MAX_LINES}-line input limit` };
    if (ch === 13 && i + 1 < text.length && text.charCodeAt(i + 1) === 10) i++;
    start = i + 1;
  }
  if (start < text.length) {
    lines.push(text.slice(start));
    if (lines.length > PROFILE_MAX_LINES) return { ok: false, detail: `profile exceeds the ${PROFILE_MAX_LINES}-line input limit` };
  }
  return { ok: true, lines };
}

interface TrieNode {
  readonly name: string;
  readonly module: string;
  totalWeight: number;
  selfWeight: number;
  readonly children: Map<string, TrieNode>;
}

interface TrieBuilder {
  readonly root: TrieNode;
  nodeCount: number;
  maxDepth: number;
  addStack: (frames: readonly { readonly name: string; readonly module: string }[], weight: number) => string | null;
}

function createTrie(): TrieBuilder {
  const root: TrieNode = { name: '', module: '', totalWeight: 0, selfWeight: 0, children: new Map() };
  const builder: TrieBuilder = {
    root,
    nodeCount: 0,
    maxDepth: 0,
    addStack(frames, weight) {
      if (frames.length === 0) return 'empty stack';
      if (frames.length > PROFILE_MAX_DEPTH) return `stack depth exceeds the ${PROFILE_MAX_DEPTH}-frame limit`;
      if (!Number.isFinite(weight) || weight <= 0) return 'frame weight must be a positive finite number';
      if (cleanWeight(weight) <= 0) return 'frame weight rounds to zero at 6 decimal places';
      const nextRootTotal = root.totalWeight + weight;
      if (!Number.isFinite(nextRootTotal) || nextRootTotal > Number.MAX_SAFE_INTEGER) return 'total profile weight exceeds safe integer bounds';
      let current = root;
      for (let depth = 0; depth < frames.length; depth++) {
        const frame = frames[depth]!;
        const key = `${frame.name}\u0000${frame.module}`;
        let child = current.children.get(key);
        if (child === undefined) {
          if (builder.nodeCount + 1 > PROFILE_MAX_FRAMES) return `profile exceeds the ${PROFILE_MAX_FRAMES}-frame limit`;
          child = { name: frame.name, module: frame.module, totalWeight: 0, selfWeight: 0, children: new Map() };
          current.children.set(key, child);
          builder.nodeCount++;
        }
        child.totalWeight += weight;
        current = child;
      }
      current.selfWeight += weight;
      root.totalWeight = nextRootTotal;
      if (frames.length > builder.maxDepth) builder.maxDepth = frames.length;
      return null;
    },
  };
  return builder;
}

const cleanWeight = (weight: number): number => (Number.isInteger(weight) ? weight : Number(weight.toFixed(6)));
const cleanFraction = (value: number): number => Math.min(1, Math.max(0, Number(value.toFixed(6))));
const formatShare = (weight: number, total: number): string => ((weight / total) * 100).toFixed(1);

function finalizeTree(builder: TrieBuilder, format: ProfileFormat, unit: ProfileUnit, idPrefix: string): ProfileParseResult {
  const totalWeight = builder.root.totalWeight;
  const cleanedTotal = cleanWeight(totalWeight);
  if (builder.nodeCount === 0 || !Number.isFinite(totalWeight) || totalWeight <= 0 || cleanedTotal <= 0) {
    return fail('malformed-input', 'empty profile: no positive samples found');
  }
  const moduleStats = new Map<string, { selfWeight: number; maxTotal: number }>();
  const collectStats = (node: TrieNode): void => {
    for (const child of node.children.values()) {
      const entry = moduleStats.get(child.module) ?? { selfWeight: 0, maxTotal: 0 };
      entry.selfWeight += child.selfWeight;
      if (child.totalWeight > entry.maxTotal) entry.maxTotal = child.totalWeight;
      moduleStats.set(child.module, entry);
      collectStats(child);
    }
  };
  collectStats(builder.root);

  const rankedModules = [...moduleStats.entries()].sort(([nameA, a], [nameB, b]) =>
    b.selfWeight - a.selfWeight || b.maxTotal - a.maxTotal || byCodeUnit(nameA, nameB));
  const slotByModule = new Map<string, ProfileModuleSlot>();
  const modules: ProfileModuleEntry[] = [];
  if (rankedModules.length <= PROFILE_MODULE_SLOTS) {
    rankedModules.forEach(([module, stat], index) => {
      const slot = (index + 1) as ProfileModuleSlot;
      slotByModule.set(module, slot);
      modules.push({ slot, module, selfWeight: cleanWeight(stat.selfWeight), sharePercent: formatShare(stat.selfWeight, totalWeight) });
    });
  } else {
    const direct = PROFILE_MODULE_SLOTS - 1;
    rankedModules.slice(0, direct).forEach(([module, stat], index) => {
      const slot = (index + 1) as ProfileModuleSlot;
      slotByModule.set(module, slot);
      modules.push({ slot, module, selfWeight: cleanWeight(stat.selfWeight), sharePercent: formatShare(stat.selfWeight, totalWeight) });
    });
    let otherWeight = 0;
    const rest = rankedModules.slice(direct);
    for (const [module, stat] of rest) {
      slotByModule.set(module, PROFILE_MODULE_SLOTS as ProfileModuleSlot);
      otherWeight += stat.selfWeight;
    }
    modules.push({
      slot: PROFILE_MODULE_SLOTS as ProfileModuleSlot,
      module: 'Other modules',
      selfWeight: cleanWeight(otherWeight),
      sharePercent: formatShare(otherWeight, totalWeight),
      otherModules: rest.length,
    });
  }

  const frames: ProfileFrameNode[] = [];
  let seq = 0;
  const visit = (node: TrieNode, depth: number, startWeight: number): void => {
    const ordered = [...node.children.values()].sort((a, b) => b.totalWeight - a.totalWeight || byCodeUnit(a.name, b.name));
    let cursor = startWeight;
    for (const child of ordered) {
      seq++;
      frames.push({
        id: `${idPrefix}-frame-${seq}`,
        name: child.name,
        module: child.module,
        slot: slotByModule.get(child.module)!,
        depth,
        startFraction: cleanFraction(cursor / totalWeight),
        widthFraction: cleanFraction(child.totalWeight / totalWeight),
        totalWeight: cleanWeight(child.totalWeight),
        selfWeight: cleanWeight(child.selfWeight),
        sharePercent: formatShare(child.totalWeight, totalWeight),
      });
      visit(child, depth + 1, cursor);
      cursor += child.totalWeight;
    }
  };
  visit(builder.root, 1, 0);

  return {
    ok: true,
    profile: {
      format,
      unit,
      totalWeight: cleanedTotal,
      maxDepth: builder.maxDepth,
      frameCount: frames.length,
      modules,
      frames,
    },
  };
}

/** Parse Brendan Gregg collapsed-stack format: `<frame1>;<frame2>;... <positive-integer>`. */
export function parseCollapsedStacks(text: string, idPrefix = 'flamegraph-1'): ProfileParseResult {
  if (Buffer.byteLength(text, 'utf8') > PROFILE_MAX_BYTES) {
    return fail('oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte input limit`);
  }
  const split = splitBoundedLines(text);
  if (!split.ok) return fail('oversize-input', split.detail);
  const trie = createTrie();
  let sampleLines = 0;
  for (let i = 0; i < split.lines.length; i++) {
    const line = split.lines[i]!;
    if (line === '') continue;
    const sep = line.lastIndexOf(' ');
    if (sep <= 0) return fail('malformed-input', `line ${i + 1}: expected "<frames> <positive-integer>"`);
    const stackText = line.slice(0, sep);
    const weightText = line.slice(sep + 1);
    if (!/^[1-9][0-9]*$/u.test(weightText)) return fail('malformed-input', `line ${i + 1}: sample weight must be a positive base-10 integer`);
    const weight = Number(weightText);
    if (!Number.isSafeInteger(weight)) return fail('malformed-input', `line ${i + 1}: sample weight exceeds safe integer bounds`);
    const rawFrames = stackText.split(';');
    if (rawFrames.length > PROFILE_MAX_DEPTH) return fail('oversize-input', `line ${i + 1}: stack depth exceeds the ${PROFILE_MAX_DEPTH}-frame limit`);
    const frames: { readonly name: string; readonly module: string }[] = [];
    for (const raw of rawFrames) {
      if (!validLabel(raw)) return fail('malformed-input', `line ${i + 1}: frame label is empty, over ${PROFILE_LABEL_LIMIT} code points, or holds control bytes`);
      frames.push({ name: raw, module: moduleOfFrame(raw) });
    }
    const err = trie.addStack(frames, weight);
    if (err !== null) {
      return fail(err.includes('limit') ? 'oversize-input' : 'malformed-input', `line ${i + 1}: ${err}`);
    }
    sampleLines++;
  }
  if (sampleLines === 0) return fail('malformed-input', 'empty profile: no collapsed stack lines found');
  return finalizeTree(trie, 'collapsed-stacks', 'samples', idPrefix);
}

type UnitFamily = 'time' | 'bytes' | 'count';
interface PprofUnitSpec { readonly family: UnitFamily; readonly factor: number; readonly rank: number; readonly unit: ProfileUnit }
const PPROF_UNITS: Readonly<Record<string, PprofUnitSpec>> = {
  '': { family: 'count', factor: 1, rank: 0, unit: 'count' },
  ns: { family: 'time', factor: 1, rank: 0, unit: 'nanoseconds' },
  us: { family: 'time', factor: 1_000, rank: 1, unit: 'microseconds' },
  '\u00b5s': { family: 'time', factor: 1_000, rank: 1, unit: 'microseconds' },
  ms: { family: 'time', factor: 1_000_000, rank: 2, unit: 'milliseconds' },
  s: { family: 'time', factor: 1_000_000_000, rank: 3, unit: 'seconds' },
  B: { family: 'bytes', factor: 1, rank: 0, unit: 'bytes' },
  kB: { family: 'bytes', factor: 1024, rank: 1, unit: 'bytes' },
  KB: { family: 'bytes', factor: 1024, rank: 1, unit: 'bytes' },
  MB: { family: 'bytes', factor: 1024 * 1024, rank: 2, unit: 'bytes' },
  GB: { family: 'bytes', factor: 1024 * 1024 * 1024, rank: 3, unit: 'bytes' },
  TB: { family: 'bytes', factor: 1024 * 1024 * 1024 * 1024, rank: 4, unit: 'bytes' },
};
const PPROF_PREAMBLE = /^(?:File:|Build ID:|Type:|Time:|Duration:|Active filters:|Showing nodes accounting for\b|Showing top \d+ nodes out of \d+\b|Dropped \d+ nodes\b)/u;
const PPROF_HEADER = /^\s*flat\s+flat%\s+sum%\s+cum\s+cum%\s*$/u;
const PPROF_ROW = /^\s*([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z\u00b5]*)\s+[0-9]+(?:\.[0-9]+)?%\s+[0-9]+(?:\.[0-9]+)?%\s+([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z\u00b5]*)\s+[0-9]+(?:\.[0-9]+)?%\s+(.+?)\s*$/u;

/** Parse `go tool pprof -top` / `-text` tabular output into flat self-cost frames. */
export function parsePprofText(text: string, idPrefix = 'flamegraph-1'): ProfileParseResult {
  if (Buffer.byteLength(text, 'utf8') > PROFILE_MAX_BYTES) {
    return fail('oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte input limit`);
  }
  const split = splitBoundedLines(text);
  if (!split.ok) return fail('oversize-input', split.detail);

  let headerIndex = -1;
  for (let i = 0; i < split.lines.length; i++) {
    const trimmed = split.lines[i]!.trim();
    if (trimmed === '') continue;
    if (PPROF_HEADER.test(trimmed)) { headerIndex = i; break; }
    if (!PPROF_PREAMBLE.test(trimmed)) return fail('malformed-input', `line ${i + 1}: unexpected line before pprof column header`);
  }
  if (headerIndex === -1) return fail('malformed-input', 'missing pprof column header (flat flat% sum% cum cum%)');

  const rawRows: { readonly line: number; readonly flat: number; readonly spec: PprofUnitSpec; readonly name: string }[] = [];
  let family: UnitFamily | null = null;
  let finestSpec: PprofUnitSpec | null = null;
  for (let i = headerIndex + 1; i < split.lines.length; i++) {
    const trimmed = split.lines[i]!.trim();
    if (trimmed === '') continue;
    const match = PPROF_ROW.exec(trimmed);
    if (match === null) return fail('malformed-input', `line ${i + 1}: malformed pprof row`);
    const flatValue = Number(match[1]!);
    const flatSuffix = match[2]!;
    const cumValue = Number(match[3]!);
    const cumSuffix = match[4]!;
    const name = match[5]!;
    if (!Number.isFinite(flatValue) || flatValue < 0 || !Number.isFinite(cumValue) || cumValue < 0) {
      return fail('malformed-input', `line ${i + 1}: pprof values must be non-negative finite numbers`);
    }
    const flatSpec = PPROF_UNITS[flatSuffix];
    const cumSpec = PPROF_UNITS[cumSuffix];
    if (flatSpec === undefined || cumSpec === undefined) return fail('malformed-input', `line ${i + 1}: unrecognized pprof unit`);
    if (flatValue > 0 && cumValue > 0 && flatSpec.family !== cumSpec.family) {
      return fail('malformed-input', `line ${i + 1}: mixed pprof unit families`);
    }
    if (!validLabel(name)) return fail('malformed-input', `line ${i + 1}: frame label is empty, over ${PROFILE_LABEL_LIMIT} code points, or holds control bytes`);
    if (flatValue === 0) continue;
    if (family === null) family = flatSpec.family;
    else if (family !== flatSpec.family) return fail('malformed-input', `line ${i + 1}: mixed pprof unit families`);
    if (finestSpec === null || flatSpec.rank < finestSpec.rank) finestSpec = flatSpec;
    rawRows.push({ line: i + 1, flat: flatValue, spec: flatSpec, name });
  }
  if (rawRows.length === 0 || finestSpec === null) return fail('malformed-input', 'empty pprof profile: no rows with positive flat cost');

  const targetUnit: ProfileUnit = finestSpec.family === 'bytes' ? 'bytes' : finestSpec.unit;
  const divisor = finestSpec.family === 'bytes' ? 1 : finestSpec.factor;
  const trie = createTrie();
  for (const row of rawRows) {
    const scaled = row.flat * (row.spec.factor / divisor);
    const err = trie.addStack([{ name: row.name, module: moduleOfFrame(row.name) }], scaled);
    if (err !== null) {
      return fail(err.includes('limit') ? 'oversize-input' : 'malformed-input', `line ${row.line}: ${err}`);
    }
  }
  return finalizeTree(trie, 'pprof-text', targetUnit, idPrefix);
}

const SPEEDSCOPE_UNITS: Readonly<Record<string, ProfileUnit>> = {
  none: 'count',
  nanoseconds: 'nanoseconds',
  microseconds: 'microseconds',
  milliseconds: 'milliseconds',
  seconds: 'seconds',
  bytes: 'bytes',
};

/** Parse speedscope JSON (`sampled` and `evented` profiles) under strict JSON and frame caps. */
export function parseSpeedscopeJson(text: string, idPrefix = 'flamegraph-1'): ProfileParseResult {
  if (Buffer.byteLength(text, 'utf8') > PROFILE_MAX_BYTES) {
    return fail('oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte input limit`);
  }
  let parsed: unknown;
  try {
    parsed = parseBoundedJson(text, { maxBytes: PROFILE_MAX_BYTES, maxNodes: 50_000, maxDepth: 16 });
  } catch (cause) {
    if (cause instanceof BoundedJsonError && (cause.code === 'byte-limit' || cause.code === 'node-limit' || cause.code === 'depth-limit')) {
      return fail('oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte, JSON node, or JSON depth input limit`);
    }
    return fail('malformed-input', 'speedscope input is not bounded JSON');
  }
  if (!isRecord(parsed) || !isRecord(parsed['shared']) || !Array.isArray(parsed['shared']['frames']) || !Array.isArray(parsed['profiles'])) {
    return fail('malformed-input', 'speedscope JSON must carry shared.frames and profiles arrays');
  }
  const rawFrames = parsed['shared']['frames'] as unknown[];
  if (rawFrames.length === 0) return fail('malformed-input', 'speedscope shared.frames is empty');
  if (rawFrames.length > PROFILE_MAX_FRAMES) return fail('oversize-input', `speedscope shared.frames exceeds the ${PROFILE_MAX_FRAMES}-frame limit`);

  const sharedFrames: { readonly name: string; readonly module: string }[] = [];
  for (let i = 0; i < rawFrames.length; i++) {
    const entry = rawFrames[i];
    if (!isRecord(entry) || typeof entry['name'] !== 'string' || !validLabel(entry['name'])) {
      return fail('malformed-input', `speedscope shared.frames[${i}] has an invalid name`);
    }
    const file = entry['file'];
    if (file !== undefined && (typeof file !== 'string' || !validLabel(file))) {
      return fail('malformed-input', `speedscope shared.frames[${i}] has an invalid file path`);
    }
    sharedFrames.push({ name: entry['name'], module: moduleOfFrame(entry['name'], file) });
  }

  const profiles = parsed['profiles'] as unknown[];
  if (profiles.length === 0) return fail('malformed-input', 'speedscope profiles array is empty');
  const activeIndex = parsed['activeProfileIndex'] ?? 0;
  if (typeof activeIndex !== 'number' || !Number.isSafeInteger(activeIndex) || activeIndex < 0 || activeIndex >= profiles.length) {
    return fail('malformed-input', 'speedscope activeProfileIndex is out of range');
  }
  const active = profiles[activeIndex];
  if (!isRecord(active) || typeof active['type'] !== 'string' || typeof active['unit'] !== 'string') {
    return fail('malformed-input', 'speedscope active profile is missing type or unit');
  }
  const unit = SPEEDSCOPE_UNITS[active['unit']];
  if (unit === undefined) return fail('malformed-input', 'speedscope active profile carries an unrecognized unit');

  const trie = createTrie();
  if (active['type'] === 'sampled') {
    const samples = active['samples'], weights = active['weights'];
    if (!Array.isArray(samples) || !Array.isArray(weights) || samples.length === 0 || samples.length !== weights.length) {
      return fail('malformed-input', 'speedscope sampled profile requires non-empty samples and weights of equal length');
    }
    if (samples.length > PROFILE_MAX_LINES) {
      return fail('oversize-input', `speedscope sampled profile exceeds the ${PROFILE_MAX_LINES}-sample limit`);
    }
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i], weight = weights[i];
      if (!Array.isArray(sample) || sample.length === 0) return fail('malformed-input', `speedscope samples[${i}] must be a non-empty frame list`);
      if (sample.length > PROFILE_MAX_DEPTH) return fail('oversize-input', `speedscope samples[${i}] exceeds the ${PROFILE_MAX_DEPTH}-frame depth limit`);
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
        return fail('malformed-input', `speedscope weights[${i}] must be a positive finite number`);
      }
      const stack: { readonly name: string; readonly module: string }[] = [];
      for (const frameIndex of sample) {
        if (typeof frameIndex !== 'number' || !Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= sharedFrames.length) {
          return fail('malformed-input', `speedscope samples[${i}] names an out-of-range frame index`);
        }
        stack.push(sharedFrames[frameIndex]!);
      }
      const err = trie.addStack(stack, weight);
      if (err !== null) return fail(err.includes('limit') ? 'oversize-input' : 'malformed-input', `speedscope samples[${i}]: ${err}`);
    }
    return finalizeTree(trie, 'speedscope-json', unit, idPrefix);
  }

  if (active['type'] === 'evented') {
    const events = active['events'];
    if (!Array.isArray(events) || events.length === 0) return fail('malformed-input', 'speedscope evented profile requires a non-empty events array');
    if (events.length > PROFILE_MAX_LINES) {
      return fail('oversize-input', `speedscope evented profile exceeds the ${PROFILE_MAX_LINES}-event limit`);
    }
    const openStack: number[] = [];
    let prevAt: number | null = null;
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (!isRecord(event) || (event['type'] !== 'O' && event['type'] !== 'C')) {
        return fail('malformed-input', `speedscope events[${i}] must have type "O" or "C"`);
      }
      const frameIndex = event['frame'], at = event['at'];
      if (typeof frameIndex !== 'number' || !Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= sharedFrames.length) {
        return fail('malformed-input', `speedscope events[${i}] names an out-of-range frame index`);
      }
      if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) {
        return fail('malformed-input', `speedscope events[${i}] must carry a finite non-negative timestamp`);
      }
      if (prevAt !== null && at < prevAt) {
        return fail('malformed-input', `speedscope events[${i}] moves backwards in time`);
      }
      if (prevAt !== null && at > prevAt && openStack.length > 0) {
        const stack = openStack.map((index) => sharedFrames[index]!);
        const err = trie.addStack(stack, at - prevAt);
        if (err !== null) return fail(err.includes('limit') ? 'oversize-input' : 'malformed-input', `speedscope events[${i}]: ${err}`);
      }
      prevAt = at;
      if (event['type'] === 'O') {
        openStack.push(frameIndex);
        if (openStack.length > PROFILE_MAX_DEPTH) {
          return fail('oversize-input', `speedscope events[${i}] exceeds the ${PROFILE_MAX_DEPTH}-frame depth limit`);
        }
      } else {
        const top = openStack.pop();
        if (top !== frameIndex) return fail('malformed-input', `speedscope events[${i}] closes a frame that is not open`);
      }
    }
    if (openStack.length !== 0) return fail('malformed-input', 'speedscope evented profile has unclosed frame events');
    return finalizeTree(trie, 'speedscope-json', unit, idPrefix);
  }

  return fail('malformed-input', 'speedscope active profile type must be "sampled" or "evented"');
}

export function parseCommittedProfile(text: string, format: ProfileFormat, idPrefix = 'flamegraph-1'): ProfileParseResult {
  switch (format) {
    case 'collapsed-stacks': return parseCollapsedStacks(text, idPrefix);
    case 'pprof-text': return parsePprofText(text, idPrefix);
    case 'speedscope-json': return parseSpeedscopeJson(text, idPrefix);
  }
}
