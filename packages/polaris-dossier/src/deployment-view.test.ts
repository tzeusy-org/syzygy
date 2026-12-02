import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { COMPUTED_MAP_MAX_BOXES } from '@syzygy/polaris-generation-core/live';
import { DEPLOYMENT_VIEW_MAX_BOXES, DEPLOYMENT_VIEW_RULE, deploymentView } from './deployment-view.js';
import type { VerifiedBlob } from './git-object-reader.js';
import { deriveManifestFacts, type ManifestFacts } from './manifest-facts.js';
import { PAGE_VIEW_DERIVED_V2, PAGE_VIEW_TABLE, PAGE_VIEW_TABLE_ID, PAGE_VIEW_TABLE_V2_ID, pageViewTableOf } from './page-views.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-3efd.42 (REQ-polaris-generation-034 version 2.77): rule `deployment-view` version 1 over the manifestFacts member the bound policy's
// screen and the real recognizers derive from a tree, one fixture per format (Compose, Kubernetes, Terraform) and one that declares none.
// Every expected view, label, identity, state and reason is a literal written from the fixture text before the rule ran.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json'))), true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

const idOf = (p: string): string => createHash('sha1').update(p).digest('hex');
/** The member the recognizers derive from `tree`, every file of it readable. */
async function member(tree: Record<string, string>): Promise<ManifestFacts> {
  const entries = Object.keys(tree).map((p) => ({ path: p, mode: '100644', id: idOf(p) }));
  const read = async (p: string): Promise<VerifiedBlob> => ({ path: p, mode: '100644', id: '0'.repeat(40), bytes: new TextEncoder().encode(tree[p]!) });
  return deriveManifestFacts({ entries, screen: V2, consented: null, read });
}

const COMPOSE = 'services:\n  web:\n    image: nginx:1.27\n    ports:\n      - "8080:80"\n    depends_on: [api]\n  api:\n    image: app/api:2\n'
  + '    depends_on:\n      - db\n      - cache\n  db:\n    image: postgres:16\n';
const KUBERNETES = 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n---\napiVersion: v1\nkind: Service\n';
const TERRAFORM = 'resource "aws_instance" "web" {\n  ami = "x"\n}\n\nmodule "vpc" {\n  source = "./modules/vpc"\n}\n\nvariable "env" {}\n';

describe('deployment view (rule deployment-view version 1, version 2.77)', () => {
  it('Compose: one box per service, labelled with its one image, and a depends-on arrow only between services of the file', async () => {
    expect(deploymentView(await member({ 'compose.yaml': COMPOSE }))).toEqual({
      state: 'drawn', reason: null,
      boxes: [
        { id: '_manifest-1', label: 'service web: nginx:1.27' },
        { id: '_manifest-5', label: 'service api: app/api:2' },
        { id: '_manifest-9', label: 'service db: postgres:16' },
      ],
      // `api` depends on `cache`, which the file does not declare: that fact draws no arrow.
      arrows: [{ id: '_manifest-4', from: '_manifest-1', to: '_manifest-5' }, { id: '_manifest-7', from: '_manifest-5', to: '_manifest-9' }],
    });
  });

  it('Kubernetes: one box per object, `<kind> <name>`, and `<kind> with no name` where its name is null', async () => {
    expect(deploymentView(await member({ 'deploy/app.yaml': KUBERNETES }))).toEqual({
      state: 'drawn', reason: null,
      boxes: [{ id: '_manifest-1', label: 'Deployment api' }, { id: '_manifest-2', label: 'Service with no name' }], arrows: [],
    });
  });

  it('Terraform: one box per resource, `<type> <name>`, and per module, `module <name>`; a variable draws nothing', async () => {
    expect(deploymentView(await member({ 'infra/main.tf': TERRAFORM }))).toEqual({
      state: 'drawn', reason: null,
      boxes: [{ id: '_manifest-1', label: 'aws_instance web' }, { id: '_manifest-2', label: 'module vpc' }], arrows: [],
    });
  });

  it('none declared: a tree whose every candidate was read and lists no service, object, resource or module, though a make target is', async () => {
    expect(deploymentView(await member({ Makefile: 'build:\n\tcc main.c\n', 'package.json': '{"name": "a"}' }))).toEqual({ state: 'none-declared', reason: null, boxes: [], arrows: [] });
    expect(deploymentView(await member({}))).toEqual({ state: 'none-declared', reason: null, boxes: [], arrows: [] });
  });

  it('Unknown, never none declared, where a candidate file could not be read for facts', async () => {
    expect(deploymentView(await member({ 'compose.yaml': 'services:\n  - web\n' }))).toEqual({ state: 'unknown', reason: 'unread', boxes: [], arrows: [] });
  });

  it('Unknown for a candidate set apart, one left out for its path, and a value left out, each with its reason', async () => {
    expect(deploymentView(await member({ 'tests/docker-compose.yml': COMPOSE }))).toEqual({ state: 'unknown', reason: 'set-apart', boxes: [], arrows: [] });
    // A fake token assembled from pieces, as a directory name: a secret detector matches the path, so the file is never read.
    const secret = ['gh', 'p_', 'k'.repeat(36)].join('');
    expect(deploymentView(await member({ [`${secret}/compose.yaml`]: COMPOSE }))).toEqual({ state: 'unknown', reason: 'withheld', boxes: [], arrows: [] });
    // The one service's name is past the value bound, so no `service` fact is recorded.
    expect(deploymentView(await member({ 'compose.yaml': `services:\n  ${'s'.repeat(300)}:\n    image: a\n` }))).toEqual({ state: 'unknown', reason: 'values-left-out', boxes: [], arrows: [] });
  });

  it('reads the reasons in order: a set-apart candidate before an unread one', async () => {
    expect(deploymentView(await member({ 'tests/docker-compose.yml': COMPOSE, 'compose.yaml': 'services:\n  - web\n' })).reason).toBe('set-apart');
  });

  it('a drawn view resting on an unread file is partial: drawn, with its reason', async () => {
    expect(deploymentView(await member({ 'b/compose.yaml': 'services:\n  - web\n', 'infra/main.tf': TERRAFORM }))).toEqual({
      state: 'drawn', reason: 'unread', boxes: [{ id: '_manifest-1', label: 'aws_instance web' }, { id: '_manifest-2', label: 'module vpc' }], arrows: [],
    });
  });

  it('reads the three recognizers alone: an unread Makefile or CMake file leaves an absent declaration absent', async () => {
    const m = await member({ Makefile: 'build: $(\n', 'CMakeLists.txt': 'add_executable(\n' });
    if (m.state !== 'derived') throw new Error('expected a derived member');
    // Precondition: both files are Unknown to their own recognizers.
    expect(m.recognizers.filter((r) => r.rule === 'makefile' || r.rule === 'cmake-lists').map((r) => [r.rule, r.unknown])).toEqual([['makefile', 1], ['cmake-lists', 1]]);
    expect(deploymentView(m)).toEqual({ state: 'none-declared', reason: null, boxes: [], arrows: [] });
  });

  it('Unknown for `manifests` where no member is established, and for `not-listed` where facts are counted and not listed', () => {
    expect(deploymentView(undefined)).toEqual({ state: 'unknown', reason: 'manifests', boxes: [], arrows: [] });
    expect(deploymentView({ format: 'polaris-dossier-manifest-facts/2', state: 'unknown', why: 'x' } as ManifestFacts)).toEqual({ state: 'unknown', reason: 'manifests', boxes: [], arrows: [] });
    const unlisted = {
      format: 'polaris-dossier-manifest-facts/2', state: 'derived', screeningPolicy: { policyId: 'p', policyVersion: '2.0.0', sha256: '0'.repeat(64) },
      recognizers: ['compose-file', 'kubernetes-manifest', 'terraform-configuration'].map((rule) => ({ rule, ruleVersion: 1, label: 'inferred', candidates: 0,
        secretPathsLeftOut: 0, setApart: 0, inferred: 0, unknown: 0, valuesLeftOut: 0, facts: 0, files: [], filesNotListed: 0 })),
      facts: [], factsNotListed: 1,
      remainder: { files: 0, secretPathsLeftOut: 0, candidates: 0, notCandidates: 0, places: [], placesNotListed: 0, filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0 },
    } as unknown as ManifestFacts;
    expect(deploymentView(unlisted)).toEqual({ state: 'unknown', reason: 'not-listed', boxes: [], arrows: [] });
  });

  it('too many: more than 25 boxes are listed and not drawn, with no arrow', async () => {
    const tf = Array.from({ length: 26 }, (_, i) => `resource "null_resource" "r${i}" {}\n`).join('');
    const view = deploymentView(await member({ 'main.tf': tf }));
    expect([view.state, view.reason, view.boxes.length, view.arrows.length, view.boxes[25]]).toEqual(['too-many', null, 26, 0, { id: '_manifest-26', label: 'null_resource r25' }]);
    const at25 = deploymentView(await member({ 'main.tf': tf.split('\n').slice(0, 25).join('\n') }));
    expect([at25.state, at25.boxes.length]).toEqual(['drawn', 25]);
  });

  it('a depends-on naming a service only another file declares draws no arrow: no box of one file is joined to one of another', async () => {
    const view = deploymentView(await member({
      'compose.yaml': 'services:\n  web:\n    image: a\n    depends_on: [db]\n',
      'other/compose.yaml': 'services:\n  db:\n    image: b\n',
    }));
    expect(view).toEqual({
      state: 'drawn', reason: null,
      boxes: [{ id: '_manifest-1', label: 'service web: a' }, { id: '_manifest-4', label: 'service db: b' }], arrows: [],
    });
  });

  it('takes an image from its own file alone: a service of the same name in another file keeps its bare label', async () => {
    const view = deploymentView(await member({ 'compose.yaml': 'services:\n  web:\n    image: a\n', 'other/compose.yaml': 'services:\n  web: {}\n' }));
    expect(view.boxes).toEqual([{ id: '_manifest-1', label: 'service web: a' }, { id: '_manifest-3', label: 'service web' }]);
  });

  // Members built by hand: two image facts for one service, and a file counted and not listed with no Unknown entry, neither of which the
  // 2.14 recognizers produce today, pin the rule's own words ("exactly one", "`unknown` or `filesNotListed`").
  const handMember = (facts: unknown[], entry: Record<string, number>): ManifestFacts => ({
    format: 'polaris-dossier-manifest-facts/2', state: 'derived', screeningPolicy: { policyId: 'p', policyVersion: '2.0.0', sha256: '0'.repeat(64) },
    recognizers: ['compose-file', 'kubernetes-manifest', 'terraform-configuration'].map((rule) => ({ rule, ruleVersion: 1, label: 'inferred', candidates: 0,
      secretPathsLeftOut: 0, setApart: 0, inferred: 0, unknown: 0, valuesLeftOut: 0, facts: 0, files: [], filesNotListed: 0, ...(rule === 'compose-file' ? entry : {}) })),
    facts, factsNotListed: 0,
    remainder: { files: 0, secretPathsLeftOut: 0, candidates: 0, notCandidates: 0, places: [], placesNotListed: 0, filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0 },
  } as unknown as ManifestFacts);
  const composeFact = (k: number, fact: string, members: Record<string, string>) => ({ id: `_manifest-${k}`, fact, rule: 'compose-file', ruleVersion: 1, path: 'compose.yaml', lines: [k, k], ...members, epistemic: 'inferred' });

  it('labels a service with its image only where its file lists exactly one', () => {
    const view = deploymentView(handMember([composeFact(1, 'service', { service: 'web' }), composeFact(2, 'service-image', { service: 'web', image: 'a' }), composeFact(3, 'service-image', { service: 'web', image: 'b' })], { candidates: 1, inferred: 1, facts: 3 }));
    expect(view.boxes).toEqual([{ id: '_manifest-1', label: 'service web' }]);
  });

  it('reads a file counted and not listed as unread, whatever its Unknown count', () => {
    expect(deploymentView(handMember([], { candidates: 1, inferred: 1, filesNotListed: 1 }))).toEqual({ state: 'unknown', reason: 'unread', boxes: [], arrows: [] });
  });

  it('fails closed where an entry of the three recognizers is missing: not established, never none declared (R42-CODE N2)', () => {
    for (const missing of ['compose-file', 'kubernetes-manifest', 'terraform-configuration']) {
      const whole = handMember([], {});
      const member = { ...whole, recognizers: (whole as unknown as { recognizers: { rule: string }[] }).recognizers.filter((r) => r.rule !== missing) } as unknown as ManifestFacts;
      expect(deploymentView(member), missing).toEqual({ state: 'unknown', reason: 'manifests', boxes: [], arrows: [] });
    }
    expect(deploymentView(handMember([], {}))).toEqual({ state: 'none-declared', reason: null, boxes: [], arrows: [] });
  });

  it('reads a value left out as Unknown on its own, with no other count set (R42-CODE N6)', () => {
    expect(deploymentView(handMember([], { candidates: 1, inferred: 1, valuesLeftOut: 1 }))).toEqual({ state: 'unknown', reason: 'values-left-out', boxes: [], arrows: [] });
    // With a box, the same count makes the view partial rather than whole.
    expect(deploymentView(handMember([composeFact(1, 'service', { service: 'web' })], { candidates: 1, inferred: 1, valuesLeftOut: 1, facts: 1 })))
      .toEqual({ state: 'drawn', reason: 'values-left-out', boxes: [{ id: '_manifest-1', label: 'service web' }], arrows: [] });
  });

  it('takes its bound and its rule from one place: 25 boxes, rule deployment-view version 1 (R42-CODE N3, N4)', () => {
    expect(DEPLOYMENT_VIEW_MAX_BOXES).toBe(25);
    expect(COMPUTED_MAP_MAX_BOXES).toBe(25);
    expect(DEPLOYMENT_VIEW_RULE).toEqual({ id: 'deployment-view', version: 1 });
  });

  it('reads table v2 as table v1, every row and kind unchanged, with one derived view on the deployment row, for v26 and its successors (R42-CODE N4)', () => {
    const V1_ROWS = {
      'building-blocks': ['containment', 'boundary', 'dependency'], runtime: ['flow', 'sequence', 'swimlane', 'state', 'lifecycle', 'state-machine'],
      deployment: ['placement'], workflow: ['sequence', 'swimlane'], alternatives: ['matrix'], narrative: [],
    };
    expect(Object.entries(PAGE_VIEW_TABLE)).toEqual(Object.entries(V1_ROWS));
    expect(PAGE_VIEW_DERIVED_V2).toEqual({ deployment: ['deployment-view'] });
    expect(PAGE_VIEW_DERIVED_V2['deployment']).toEqual([DEPLOYMENT_VIEW_RULE.id]);
    expect([PAGE_VIEW_TABLE_ID, PAGE_VIEW_TABLE_V2_ID]).toEqual(['polaris-dossier-page-views-v1', 'polaris-dossier-page-views-v2']);
    expect(['polaris-dossier-local-draft-v23', 'polaris-dossier-local-draft-v24', 'polaris-dossier-local-draft-v25', 'polaris-dossier-local-draft-v26', 'polaris-dossier-local-draft-v27', 'polaris-dossier-local-draft-v28']
      .map(pageViewTableOf)).toEqual([null, 'polaris-dossier-page-views-v1', 'polaris-dossier-page-views-v1', 'polaris-dossier-page-views-v2', 'polaris-dossier-page-views-v2', 'polaris-dossier-page-views-v2']);
  });
});

