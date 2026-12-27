// `syzygy site providers`: read `.agents/skills/syzygy/references/providers.json`
// and verify all four required surfaces, valid modes, and entry/source availability.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import { SITE_CONTRACT_VERSION, isWithinPath, readBoundedJsonFile } from './contract.js';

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
      readonly inspectionScope: string;
      readonly surfaces: readonly ProviderStatus[];
    }
  | {
      readonly ok: false;
      readonly root: string;
      readonly providersFile: string;
      readonly error: string;
    };

const PROVIDERS_INSPECTION_SCOPE =
  'Registry validation only: checks providers.json stage declarations and entry file presence on disk; does not execute adapters or verify runtime executability.';

const PROVIDERS_REL = path.join('.agents', 'skills', 'syzygy', 'references', 'providers.json');
const REQUIRED_PROVIDER_SURFACES = ['platform', 'polaris', 'orrery', 'trajectory'] as const;
const VALID_PROVIDER_MODES = new Set(['adapter', 'helper', 'supplement', 'reference', 'none']);
const VALID_STAGES_BY_SURFACE: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['platform', new Set(['launch', 'join', 'check', 'diff', 'run', 'providers'])],
  ['polaris', new Set(['record', 'page'])],
  ['orrery', new Set(['record', 'link', 'page'])],
  ['trajectory', new Set(['record', 'link', 'page', 'export-v02'])],
]);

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

  const loaded = readBoundedJsonFile(providersFile, undefined, root);
  if (!loaded.ok) {
    return { ok: false, root, providersFile, error: loaded.error };
  }
  const parsed = loaded.data;

  if (!isRecord(parsed) || parsed['contract'] !== SITE_CONTRACT_VERSION || !isRecord(parsed['surfaces'])) {
    return {
      ok: false,
      root,
      providersFile,
      error: `providers.json must hold contract: ${SITE_CONTRACT_VERSION} and a surfaces object`,
    };
  }

  const rawSurfaces = parsed['surfaces'];
  for (const required of REQUIRED_PROVIDER_SURFACES) {
    if (!Object.hasOwn(rawSurfaces, required)) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces is missing required surface ${JSON.stringify(required)}`,
      };
    }
  }

  const surfaces: ProviderStatus[] = [];
  for (const [surfaceName, rawSpec] of Object.entries(rawSurfaces)) {
    if (!isRecord(rawSpec)) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces.${surfaceName} must be an object`,
      };
    }
    const mode = rawSpec['mode'];
    if (typeof mode !== 'string' || !VALID_PROVIDER_MODES.has(mode)) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces.${surfaceName}.mode must be one of ${[...VALID_PROVIDER_MODES].join(', ')}`,
      };
    }
    const rawStages = rawSpec['stages'];
    if (rawStages !== undefined && !Array.isArray(rawStages)) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces.${surfaceName}.stages must be an array`,
      };
    }
    const stages: string[] = [];
    const allowedStages = VALID_STAGES_BY_SURFACE.get(surfaceName);
    if (Array.isArray(rawStages)) {
      for (let i = 0; i < rawStages.length; i += 1) {
        const entry = rawStages[i];
        if (typeof entry !== 'string' || entry.trim().length === 0) {
          return {
            ok: false,
            root,
            providersFile,
            error: `providers.json surfaces.${surfaceName}.stages[${i}] must be a non-empty string`,
          };
        }
        if (allowedStages !== undefined && !allowedStages.has(entry)) {
          return {
            ok: false,
            root,
            providersFile,
            error: `providers.json surfaces.${surfaceName}.stages[${i}] has unknown stage ${JSON.stringify(entry)} (expected one of ${[...allowedStages].join(', ')})`,
          };
        }
        stages.push(entry);
      }
    }
    if (mode === 'adapter' && stages.length === 0) {
      return {
        ok: false,
        root,
        providersFile,
        error: `providers.json surfaces.${surfaceName} has mode "adapter" and must declare a non-empty stages array`,
      };
    }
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
        const supMode = rawSup['mode'];
        if (typeof supMode !== 'string' || !VALID_PROVIDER_MODES.has(supMode)) {
          return {
            ok: false,
            root,
            providersFile,
            error: `providers.json surfaces.${surfaceName}.supplements[${i}].mode must be one of ${[...VALID_PROVIDER_MODES].join(', ')}`,
          };
        }
        const supEntry = asNullableString(rawSup['entry']);
        const supSource = asNullableString(rawSup['source']);
        supplements.push({
          name: asNullableString(rawSup['name']) ?? `supplement-${i + 1}`,
          mode: supMode,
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
    inspectionScope: PROVIDERS_INSPECTION_SCOPE,
    surfaces,
  };
}
