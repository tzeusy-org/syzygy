import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { PWB_RESOURCE_LIMITS } from './project-shape-observation.js';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REGISTRY_PATH = join(
  REPO_ROOT,
  '.syzygy/governance/declarations/adapter-registry/POLARIS-BUTLERS-PROJECT-SHAPE-OBSERVER-CANDIDATE.json',
);

interface RegistryJson {
  readonly entries: readonly {
    readonly resourceLimits: Record<string, number>;
  }[];
}

describe('PWB observer registry machine-ceiling constant parity (P-114 / PWB-REQ-006)', () => {
  it('matches the 16 MiB machine-response ceiling and all declared observer resourceLimits in the registry', () => {
    const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8')) as RegistryJson;
    const declared = registry.entries[0]?.resourceLimits;
    expect(declared).toBeDefined();
    expect(PWB_RESOURCE_LIMITS.maxMachineResponseBytes).toBe(16_777_216);
    for (const [key, value] of Object.entries(PWB_RESOURCE_LIMITS)) {
      expect(declared?.[key], `PWB_RESOURCE_LIMITS.${key} must match registry JSON`).toBe(value);
    }
  });
});
