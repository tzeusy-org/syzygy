// `syzygy site providers`: read `.agents/skills/syzygy/references/providers.json`
// and verify availability of each surface's declared entry and source path.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import { SITE_CONTRACT_VERSION, isWithinPath } from './contract.js';

interface ProviderSupplementStatus {
  readonly name: string;
  readonly mode: string;
  readonly branch: string | null;
  readonly entry: string | null;
  readonly entryAvailable: boolean;
  readonly source: string | null;
  readonly sourceAvailable: boolean | null;
  readonly package: string | null;
  readonly command: string | null;
  readonly targetDir: string | null;
  readonly optIn: boolean;
  readonly notes: string | null;
}

interface ProviderStatus {
  readonly surface: string;
  readonly mode: string;
  readonly stages: readonly string[];
  readonly branch: string | null;
  readonly entry: string | null;
  readonly entryAvailable: boolean;
  readonly source: string | null;
  readonly sourceAvailable: boolean | null;
  readonly command: string | null;
  readonly optIn: boolean;
  readonly trackingBead: string | null;
  readonly notes: string | null;
  readonly supplements?: readonly ProviderSupplementStatus[];
}

export type ProvidersInspection =
  | {
      readonly ok: true;
      readonly root: string;
      readonly providersFile: string;
      readonly contract: 1;
      readonly updatedAt: string | null;
      readonly surfaces: readonly ProviderStatus[];
    }
  | {
      readonly ok: false;
      readonly root: string;
      readonly providersFile: string;
      readonly error: string;
    };

const PROVIDERS_REL = path.join('.agents', 'skills', 'syzygy', 'references', 'providers.json');

function fileAvailableUnderRoot(rootReal: string, relPath: string): boolean {
  if (path.isAbsolute(relPath)) return false;
  const candidate = path.resolve(rootReal, relPath);
  const intent = resolvePathIntent(candidate);
  if (!intent.resolved || !isWithinPath(rootReal, intent.realPath)) return false;
  try {
    return fs.statSync(intent.realPath).isFile();
  } catch {
    return false;
  }
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Inspect declared surface providers relative to `repoRoot`. */
export function inspectProviders(repoRoot: string): ProvidersInspection {
  const rootIntent = resolvePathIntent(path.resolve(repoRoot));
  const root = rootIntent.resolved ? rootIntent.realPath : path.resolve(repoRoot);
  const providersFile = path.join(root, PROVIDERS_REL);

  let text: string;
  try {
    text = fs.readFileSync(providersFile, 'utf8');
  } catch (cause) {
    return {
      ok: false,
      root,
      providersFile,
      error: `cannot read ${providersFile} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return {
      ok: false,
      root,
      providersFile,
      error: `invalid JSON in ${providersFile}: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }

  if (!isRecord(parsed) || parsed['contract'] !== SITE_CONTRACT_VERSION || !isRecord(parsed['surfaces'])) {
    return {
      ok: false,
      root,
      providersFile,
      error: `providers.json must hold contract: ${SITE_CONTRACT_VERSION} and a surfaces object`,
    };
  }

  const surfaces: ProviderStatus[] = [];
  for (const [surfaceName, rawSpec] of Object.entries(parsed['surfaces'])) {
    if (!isRecord(rawSpec)) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces.${surfaceName} must be an object`,
      };
    }
    const mode = typeof rawSpec['mode'] === 'string' ? rawSpec['mode'] : 'none';
    const stages = Array.isArray(rawSpec['stages'])
      ? rawSpec['stages'].filter((item): item is string => typeof item === 'string')
      : [];
    const entry = asNullableString(rawSpec['entry']);
    const source = asNullableString(rawSpec['source']);
    let supplements: ProviderSupplementStatus[] | undefined;
    if (rawSpec['supplements'] !== undefined) {
      if (!Array.isArray(rawSpec['supplements'])) {
        return {
          ok: false,
          root,
          providersFile,
          error: `providers.json surfaces.${surfaceName}.supplements must be an array when present`,
        };
      }
      supplements = [];
      for (let i = 0; i < rawSpec['supplements'].length; i += 1) {
        const rawSup = rawSpec['supplements'][i];
        if (!isRecord(rawSup)) {
          return {
            ok: false,
            root,
            providersFile,
            error: `providers.json surfaces.${surfaceName}.supplements[${i}] must be an object`,
          };
        }
        const supEntry = asNullableString(rawSup['entry']);
        const supSource = asNullableString(rawSup['source']);
        supplements.push({
          name: asNullableString(rawSup['name']) ?? `supplement-${i + 1}`,
          mode: typeof rawSup['mode'] === 'string' ? rawSup['mode'] : 'supplement',
          branch: asNullableString(rawSup['branch']),
          entry: supEntry,
          entryAvailable: supEntry !== null && fileAvailableUnderRoot(root, supEntry),
          source: supSource,
          sourceAvailable: supSource === null ? null : fileAvailableUnderRoot(root, supSource),
          package: asNullableString(rawSup['package']),
          command: asNullableString(rawSup['command']),
          targetDir: asNullableString(rawSup['targetDir']),
          optIn: rawSup['optIn'] === true,
          notes: asNullableString(rawSup['notes']),
        });
      }
    }
    surfaces.push({
      surface: surfaceName,
      mode,
      stages,
      branch: asNullableString(rawSpec['branch']),
      entry,
      entryAvailable: entry !== null && fileAvailableUnderRoot(root, entry),
      source,
      sourceAvailable: source === null ? null : fileAvailableUnderRoot(root, source),
      command: asNullableString(rawSpec['command']),
      optIn: rawSpec['optIn'] === true,
      trackingBead: asNullableString(rawSpec['trackingBead']),
      notes: asNullableString(rawSpec['notes']),
      ...(supplements !== undefined ? { supplements } : {}),
    });
  }

  return {
    ok: true,
    root,
    providersFile,
    contract: SITE_CONTRACT_VERSION,
    updatedAt: asNullableString(parsed['updatedAt']),
    surfaces,
  };
}
