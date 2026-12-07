import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import { DOSSIER_READMISSION_POLICY_PATH, DOSSIER_READMISSION_POLICY_VERSION } from './policy-snapshot.js';

// Tier: unit (unlisted in vitest.tiers.ts). Reads only tracked repository files named literally below and starts no process.
// The source-policy pin addendum (syzygy-ycnt) over benchmark protocol version 4: every expected value is a literal.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel: string): Buffer => fs.readFileSync(path.join(ROOT, rel));

const ADDENDUM_PATH = 'docs/polaris-generation/BENCHMARK-SOURCE-POLICY-PIN-v1.md';
const FREEZE_PATH = 'docs/evidence/syzygy-ycnt/source-policy-pin-freeze-v1.json';
const PARENT_PROTOCOL_PATH = 'docs/polaris-generation/BENCHMARK-v4.md';
const PARENT_PROTOCOL_SHA256 = '1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b';
const PARENT_FREEZE_PATH = 'docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json';
const PARENT_FREEZE_SHA256 = '0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34';
const POLICY_PATH = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json';
const POLICY_VERSION = 'dossier-declared-source/3.0.0';
const POLICY_SHA256 = '1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e';
// The addendum's own digest, pinned here and in the freeze record; an edit to the addendum changes both by hand.
const PINNED_ADDENDUM_SHA256 = '1506187288997e6e3d3458beab2f8f33e2df9a4ea81b763e8c6420d3ea328726';
const STALE_CLAUSE = "the dossier run's own screening policy (`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, "
  + '`dossier-declared-source/3.0.0`, the policy `packages/polaris-dossier/src/policy-snapshot.ts` binds)';

type Freeze = {
  format: string;
  version: string;
  bead: string;
  parentProtocol: { version: string; protocolPath: string; protocolSha256: string; freezePath: string; freezeSha256: string };
  pinnedPolicy: { path: string; policyVersion: string; sha256: string };
  parts: { role: string; path: string; sha256: string }[];
};

describe('benchmark source-policy pin addendum, version 1', () => {
  it('binds over the unchanged protocol version 4 and its fifth freeze', () => {
    expect(sha256(read(PARENT_PROTOCOL_PATH))).toBe(PARENT_PROTOCOL_SHA256);
    expect(sha256(read(PARENT_FREEZE_PATH))).toBe(PARENT_FREEZE_SHA256);
  });

  it('quotes the stale clause exactly as the parent protocol still says it', () => {
    expect(read(PARENT_PROTOCOL_PATH).toString('utf8').split(STALE_CLAUSE).length).toBe(2);
    expect(read(ADDENDUM_PATH).toString('utf8').split(STALE_CLAUSE).length).toBe(2);
  });

  it('pins the committed, unedited policy 3.0.0, which the runtime still names', () => {
    const policy = read(POLICY_PATH);
    expect(sha256(policy)).toBe(POLICY_SHA256);
    expect((JSON.parse(policy.toString('utf8')) as { policyVersion: string }).policyVersion).toBe(POLICY_VERSION);
    expect(DOSSIER_READMISSION_POLICY_PATH).toBe(POLICY_PATH);
    expect(DOSSIER_READMISSION_POLICY_VERSION).toBe(POLICY_VERSION);
  });

  it('is frozen by its record, which names the parent, the pin and the addendum by digest', () => {
    const freeze = JSON.parse(read(FREEZE_PATH).toString('utf8')) as Freeze;
    expect(freeze.format).toBe('polaris-benchmark-source-policy-pin-freeze/1');
    expect(freeze.version).toBe('polaris-benchmark-source-policy-pin/1');
    expect(freeze.bead).toBe('syzygy-ycnt');
    expect(freeze.parentProtocol).toEqual({
      version: 'polaris-benchmark-protocol/4',
      protocolPath: PARENT_PROTOCOL_PATH,
      protocolSha256: PARENT_PROTOCOL_SHA256,
      freezePath: PARENT_FREEZE_PATH,
      freezeSha256: PARENT_FREEZE_SHA256,
    });
    expect(freeze.pinnedPolicy).toEqual({ path: POLICY_PATH, policyVersion: POLICY_VERSION, sha256: POLICY_SHA256 });
    expect(freeze.parts.map((part) => [part.role, part.path])).toEqual([['protocol-addendum', ADDENDUM_PATH]]);
    expect(freeze.parts[0]!.sha256).toBe(PINNED_ADDENDUM_SHA256);
    expect(sha256(read(ADDENDUM_PATH))).toBe(PINNED_ADDENDUM_SHA256);
  });
});
