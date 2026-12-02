import { COMPUTED_MAP_MAX_BOXES, type LocalDeploymentView } from '@syzygy/polaris-generation-core/live';
import { COMPOSE_FILE, KUBERNETES_MANIFEST, TERRAFORM_CONFIGURATION } from './derive-rules.js';
import type { ManifestFact, ManifestFacts } from './manifest-facts.js';

/** Rule `deployment-view` version 1 (REQ-polaris-generation-034 version 2.77, syzygy-3efd.42): the deployment view a repository declares,
 * projected from the listed facts of `compose-file`, `kubernetes-manifest` and `terraform-configuration` as one derivation holds them (the
 * facts check derives where it checks, the render's member where it renders). It reads no other recognizer: a make or CMake target says what
 * is built, not where it runs. Every box and arrow is Inferred and keeps its fact's identity; no box of one file is joined to a box of
 * another. Pure: two derivations of the same member give the same view. */

export const DEPLOYMENT_VIEW_RULE = { id: 'deployment-view', version: 1 } as const;
/** The recognizers the view reads, in the member's order. */
export const DEPLOYMENT_VIEW_RULES: readonly string[] = Object.freeze([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id, TERRAFORM_CONFIGURATION.id]);
/** At most this many boxes are drawn: the bound of a computed map's figure (version 2.9), the renderer's own constant (R42-CODE N3). */
export const DEPLOYMENT_VIEW_MAX_BOXES = COMPUTED_MAP_MAX_BOXES;

type Fact = Extract<ManifestFacts, { state: 'derived' }>['facts'][number];
const text = (fact: Fact, member: string): string => { const v = fact[member]; return typeof v === 'string' ? v : ''; };

/** The view's reason (version 2.77): the first that applies, from the member and its entries of the three recognizers, or null. A member
 * that lacks the entry of any of the three is read as not established (`manifests`): absence is stated only where each of them ran
 * (VIS-2, R42-CODE N2). */
export function deploymentViewReason(member: ManifestFacts | undefined): LocalDeploymentView['reason'] {
  if (member === undefined || member.state !== 'derived') return 'manifests';
  const entries = member.recognizers.filter((r) => DEPLOYMENT_VIEW_RULES.includes(r.rule));
  if (!DEPLOYMENT_VIEW_RULES.every((rule) => entries.some((r) => r.rule === rule))) return 'manifests';
  if (entries.some((r) => r.secretPathsLeftOut > 0)) return 'withheld';
  if (entries.some((r) => r.setApart > 0)) return 'set-apart';
  if (entries.some((r) => r.unknown > 0 || r.filesNotListed > 0)) return 'unread';
  if (entries.some((r) => r.valuesLeftOut > 0)) return 'values-left-out';
  if (member.factsNotListed > 0) return 'not-listed';
  return null;
}

export function isDeploymentDeclaration(fact: { readonly rule: string; readonly fact: string }): boolean {
  return DEPLOYMENT_VIEW_RULES.includes(fact.rule) && (
    fact.fact === 'service' || fact.fact === 'kubernetes-object' || fact.fact === 'terraform-resource' || fact.fact === 'terraform-module'
  );
}

/** The facts that can contribute boxes, in manifest fact order. */
export function deploymentDeclarations(member: ManifestFacts | undefined): readonly ManifestFact[] {
  return member?.state === 'derived' ? member.facts.filter(isDeploymentDeclaration) : [];
}

/** The view of `member`, or of no member (`undefined`, where none was derived). Its reason is set wherever one applies: with no box it makes
 * the view Unknown, and with boxes it makes the view partial. `none-declared` only where no box and no reason (VIS-2). */
export function deploymentView(member: ManifestFacts | undefined): LocalDeploymentView {
  const reason = deploymentViewReason(member);
  if (member === undefined || member.state !== 'derived') return { state: 'unknown', reason, boxes: [], arrows: [] };
  const facts = member.facts.filter((fact) => DEPLOYMENT_VIEW_RULES.includes(fact.rule));
  const images = (fact: Fact): Fact[] => facts.filter((other) => other.fact === 'service-image' && other.path === fact.path && text(other, 'service') === text(fact, 'service'));
  const boxes = deploymentDeclarations(member).flatMap((fact): { id: string; label: string }[] => {
    switch (fact.fact) {
      case 'service': {
        const image = images(fact);
        return [{ id: fact.id, label: image.length === 1 ? `service ${text(fact, 'service')}: ${text(image[0]!, 'image')}` : `service ${text(fact, 'service')}` }];
      }
      case 'kubernetes-object': return [{ id: fact.id, label: typeof fact['name'] === 'string' ? `${text(fact, 'kind')} ${fact['name']}` : `${text(fact, 'kind')} with no name` }];
      case 'terraform-resource': return [{ id: fact.id, label: `${text(fact, 'type')} ${text(fact, 'name')}` }];
      case 'terraform-module': return [{ id: fact.id, label: `module ${text(fact, 'name')}` }];
      default: return [];
    }
  });
  if (boxes.length > DEPLOYMENT_VIEW_MAX_BOXES) return { state: 'too-many', reason, boxes, arrows: [] };
  if (boxes.length > 0) {
    // The first `service` fact of the file naming each end; a `depends_on` naming no service of its file draws no arrow.
    const serviceBox = (path: string, name: string): string | undefined => facts.find((fact) => fact.fact === 'service' && fact.path === path && text(fact, 'service') === name)?.id;
    const arrows = facts.flatMap((fact) => {
      if (fact.fact !== 'service-depends-on') return [];
      const from = serviceBox(fact.path, text(fact, 'from')), to = serviceBox(fact.path, text(fact, 'to'));
      return from === undefined || to === undefined ? [] : [{ id: fact.id, from, to }];
    });
    return { state: 'drawn', reason, boxes, arrows };
  }
  return reason === null ? { state: 'none-declared', reason, boxes: [], arrows: [] } : { state: 'unknown', reason, boxes: [], arrows: [] };
}
