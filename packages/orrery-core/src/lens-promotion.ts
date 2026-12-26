import { isInertChannel } from './registry.js';
import { auditLensChromaInvariance } from './role-encodings.js';
import type { ChannelRegistryEntry, GeneratedLegend } from './types.js';

/**
 * REQ-orrery-map-surface-007 S3 (RFC9-35, VIS-4, VIS-6(a)):
 * - Personal lenses live in `.syzygy/local/` and run locally without governance promotion.
 * - Promoting a governed project lens fails closed unless backed by a VIS-4 adoption
 *   shipping complete RFC9-26 channel declarations, Unknown behavior, generated legend,
 *   and RFC9-46 tabular equivalent in the same increment.
 */

export interface PersonalLensDefinition {
  readonly id: string;
  readonly name: string;
  readonly storageNamespace: '.syzygy/local/';
  readonly description: string;
  readonly channelBindings: {
    readonly heightChannelId: string;
    readonly colorChannelId: string;
  };
}

export interface PersonalLensRegistrationResult {
  readonly ok: boolean;
  readonly scope: 'personal-local';
  readonly governancePromotionRequired: false;
  readonly lens: PersonalLensDefinition | null;
  readonly reason: string;
}

export function registerPersonalLens(def: PersonalLensDefinition): PersonalLensRegistrationResult {
  if (def.storageNamespace !== '.syzygy/local/') {
    return {
      ok: false,
      scope: 'personal-local',
      governancePromotionRequired: false,
      lens: null,
      reason: 'VIS-6(a) fail-closed: personal lenses must reside in .syzygy/local/.',
    };
  }
  if (!def.id.trim() || !def.name.trim()) {
    return {
      ok: false,
      scope: 'personal-local',
      governancePromotionRequired: false,
      lens: null,
      reason: 'Personal lens requires non-empty id and name.',
    };
  }
  return {
    ok: true,
    scope: 'personal-local',
    governancePromotionRequired: false,
    lens: def,
    reason: `Personal lens "${def.id}" registered locally in .syzygy/local/ under VIS-6(a) without governance promotion.`,
  };
}

export interface GovernedLensPromotionRequest {
  readonly lensId: string;
  readonly name: string;
  readonly adoptionRef?: string | null;
  readonly channels: readonly ChannelRegistryEntry[];
  readonly generatedLegend?: GeneratedLegend | null;
  readonly tabularEquivalent?: {
    readonly columns: readonly string[];
    readonly preservesEpistemicAndUnknown: boolean;
  } | null;
}

export interface GovernedLensPromotionResult {
  readonly ok: boolean;
  readonly status: 'promoted' | 'refused-fail-closed';
  readonly missingRequirements: readonly string[];
  readonly reason: string;
}

export function promoteGovernedLens(req: GovernedLensPromotionRequest): GovernedLensPromotionResult {
  const missing: string[] = [];

  if (!req.lensId.trim() || !req.name.trim()) {
    missing.push('non-empty lensId and name');
  }
  if (!req.adoptionRef || !req.adoptionRef.trim()) {
    missing.push('VIS-4 adoptionRef');
  }
  if (!req.channels || req.channels.length === 0) {
    missing.push('RFC9-26 channel declarations');
  } else {
    const channelMap: Record<string, ChannelRegistryEntry> = {};
    for (const ch of req.channels) {
      channelMap[ch.id] = ch;
      if (!ch.adoptionRef || !ch.adoptionRef.trim()) {
        missing.push(`channel "${ch.id}" VIS-4 adoptionRef`);
      }
      if (!isInertChannel(ch)) {
        if (!ch.unknownBehavior || !ch.unknownBehavior.trim()) {
          missing.push(`channel "${ch.id}" Unknown behavior`);
        }
        if (!ch.unit || !ch.unit.trim()) {
          missing.push(`channel "${ch.id}" measurement unit`);
        }
        if (!ch.legendSummary || !ch.legendSummary.trim()) {
          missing.push(`channel "${ch.id}" legendSummary`);
        }
        if (!ch.freshnessBehavior || !ch.freshnessBehavior.trim()) {
          missing.push(`channel "${ch.id}" freshnessBehavior`);
        }
        if (!ch.evidencePath || !ch.evidencePath.trim()) {
          missing.push(`channel "${ch.id}" evidencePath`);
        }
        if (ch.windowRequired && (!ch.window || !ch.window.trim())) {
          missing.push(`channel "${ch.id}" measurement window`);
        }
      }
    }
    const chromaAudit = auditLensChromaInvariance(channelMap);
    if (!chromaAudit.ok) {
      for (const v of chromaAudit.violations) {
        missing.push(`RFC9-25 palette violation: ${v}`);
      }
    }
  }
  if (!req.generatedLegend || req.generatedLegend.entries.length === 0) {
    missing.push('RFC9-26 generated legend');
  } else if (req.channels && req.channels.length > 0) {
    const legendIds = new Set(req.generatedLegend.entries.map((e) => e.id));
    for (const ch of req.channels) {
      if (!isInertChannel(ch) && !legendIds.has(ch.id)) {
        missing.push(`generated legend entry for channel "${ch.id}"`);
      }
    }
  }
  if (
    !req.tabularEquivalent ||
    req.tabularEquivalent.columns.length === 0 ||
    !req.tabularEquivalent.preservesEpistemicAndUnknown
  ) {
    missing.push('RFC9-46 tabular equivalent in the same increment');
  }

  if (missing.length > 0) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      missingRequirements: missing,
      reason: `RFC9-35 fail-closed: governed lens "${req.lensId}" promotion refused — missing: ${missing.join(', ')}.`,
    };
  }

  return {
    ok: true,
    status: 'promoted',
    missingRequirements: [],
    reason: `Governed lens "${req.lensId}" promoted under VIS-4 adoption ${req.adoptionRef!.trim()} with full RFC9-26 channels, legend, and RFC9-46 tabular parity.`,
  };
}
