/**
 * Canonical MCP Tool & Resource schema definitions for Orrery.
 * Shared verbatim between the stdio MCP server and the HTTP discovery endpoint (`GET /api/mcp/tools`).
 */
export const ORRERY_MCP_SERVER_INFO = {
  name: 'syzygy-orrery',
  version: '0.1.0',
  protocolVersion: '2024-11-05',
} as const;

export const ORRERY_MCP_TOOLS = [
  {
    name: 'orrery_submit_domain_classifier',
    description:
      'Submit a reusable, deterministic rule-based domain classifier (pathGlob, pathPrefix, crateOrGroup, or pathRegex rules) to classify repository code into capabilities/domains. STRONGLY PREFER writing a concise deterministic classifier checked into the repository (so every commit hash classifies in <1ms with zero LLM tokens) instead of classifying files ad-hoc with LLM tokens per commit. Enforces the configurable minimum classification bar (default >= 90% of code files); below-bar submissions are rejected fail-closed with uncovered directory gaps and deterministic starter rules.',
    inputSchema: {
      type: 'object',
      required: ['id', 'rules'],
      properties: {
        id: { type: 'string', description: 'Stable rule-set identifier (e.g. "myrepo-deterministic-v1").' },
        name: { type: 'string', description: 'Human-readable classifier name.' },
        kind: {
          type: 'string',
          enum: ['deterministic-rules'],
          default: 'deterministic-rules',
          description: 'MUST be "deterministic-rules" (reusable across commits, zero LLM tokens per commit). "ad-hoc-per-commit" is refused fail-closed (RFC9-55).',
        },
        version: { type: 'string', description: 'Optional governed classifier rule-package version (e.g. "1.0.0").' },
        adoptionRef: { type: 'string', description: 'VIS-4 adoption reference when persisting under .syzygy/map/**.' },
        sourceFile: { type: 'string', description: 'Repo path where this deterministic classifier is checked in (e.g. ".syzygy/map/domain-classifier.json").' },
        rules: {
          type: 'array',
          minItems: 1,
          maxItems: 250,
          description: 'Ordered deterministic rules mapping code files to declared capabilityIds.',
          items: {
            type: 'object',
            required: ['id', 'capabilityIds'],
            properties: {
              id: { type: 'string' },
              description: { type: 'string' },
              pathGlob: { type: 'string', description: 'POSIX glob, e.g. "core/runfile/src/**/*.rs".' },
              pathPrefix: { type: 'string', description: 'Path prefix, e.g. "core/projection/src/provenance".' },
              pathRegex: { type: 'string', description: 'Regex matched against repo-relative path.' },
              crateOrGroup: { type: 'string', description: 'Exact crate/package group name.' },
              language: { type: 'string' },
              capabilityIds: { type: 'array', minItems: 1, items: { type: 'string' } },
              placement: { type: 'string', description: 'Optional placement for multi-capability files (e.g. "shared-infrastructure").' },
              overrideExisting: { type: 'boolean', default: false },
            },
          },
        },
      },
    },
  },
  {
    name: 'orrery_get_classification_status',
    description:
      'Inspect the active minimum classification bar (default 90%), current classified code ratio, pass/fail status, active deterministic rule set, and exact uncovered directory gaps so you can write deterministic classifier rules instead of guessing.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'orrery_set_classification_bar',
    description:
      'Configure the minimum required fraction of classified code files for submitted classifier packages (e.g. 0.90 for 90%). Requires a recorded VIS-4 adoptionRef; unadopted changes fail closed retaining the last adopted bar (REQ-011 S3).',
    inputSchema: {
      type: 'object',
      required: ['minBar', 'adoptionRef'],
      properties: {
        minBar: { type: 'number', minimum: 0, maximum: 100, description: 'Minimum classified ratio (0..1 such as 0.90, or percentage 0..100 such as 90).' },
        adoptionRef: { type: 'string', description: 'Recorded VIS-4 adoption reference authorizing the bar change.' },
      },
    },
  },
  {
    name: 'orrery_submit_snapshot',
    description:
      'Submit an OrrerySnapshot (optionally bundled with a deterministic DomainClassifierSpec). Undeclared or partially mapped snapshots without a classifier package observe honestly (RFC9-45); if a classifier package is attached, it must be deterministic-rules and meet the configured minimum classification bar.',
    inputSchema: {
      type: 'object',
      required: ['snapshot'],
      properties: {
        snapshot: { type: 'object', description: 'OrrerySnapshot JSON payload.' },
        classifier: { type: 'object', description: 'Optional deterministic DomainClassifierSpec applied before checking the minimum classification bar.' },
      },
    },
  },
  {
    name: 'orrery_render_proposed_work',
    description:
      'Render hollow 3D wireframe outlines on the live Orrery city for proposed or in-progress work based on LLM-provided estimations (RFC9-40, RFC9-42, VIS-2). Never modifies observed coordinates or turns anything green; always renders as Inferred dashed wireframe outlines and pushes live to connected browsers via SSE.',
    inputSchema: {
      type: 'object',
      required: ['title', 'items'],
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        summary: { type: 'string' },
        workState: { type: 'string', enum: ['proposed', 'in-progress'], default: 'proposed' },
        statusTag: { type: 'string', enum: ['proposed', 'in-progress'] },
        exclusivityGroup: { type: 'string' },
        author: { type: 'string' },
        model: { type: 'string' },
        providerId: { type: 'string' },
        endpointUrl: { type: 'string' },
        rev: { type: 'string' },
        persist: {
          type: 'object',
          properties: {
            targetRepoId: { type: 'string' },
            targetPath: { type: 'string' },
            storageScope: { type: 'string', enum: ['session-local', 'governed-map'] },
            adoptionRef: { type: 'string' },
            ownerConsentRef: { type: 'string' },
            expectedExistingDigest: { type: 'string' },
          },
        },
        baseRevision: { type: 'string' },
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          items: {
            type: 'object',
            required: ['kind'],
            properties: {
              id: { type: 'string' },
              kind: { type: 'string', enum: ['new-file', 'modify-file', 'new-capability'] },
              path: { type: 'string' },
              capabilityId: { type: 'string' },
              label: { type: 'string' },
              nearPath: { type: 'string' },
              workState: { type: 'string', enum: ['proposed', 'in-progress'] },
              statusTag: { type: 'string', enum: ['proposed', 'in-progress'] },
              estimatedLines: { type: 'number', minimum: 1 },
              estimatedDeltaLines: { type: 'number' },
              estimatedFiles: { type: 'integer', minimum: 1, maximum: 8 },
              language: { type: 'string' },
              confidence: { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' },
              rationale: { type: 'string' },
              estimatedImports: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
  {
    name: 'orrery_list_proposals',
    description: 'List all registered proposed/in-progress work overlays, their exclusivity groups, and which proposal is currently active on the Orrery canvas.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'orrery_activate_proposal',
    description: 'Activate an existing candidate proposal by ID (switching candidate futures cleanly per RFC9-40).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
  },
  {
    name: 'orrery_clear_proposed_work',
    description: 'Clear the active hollow outline overlay from the live Orrery city (or delete a specific proposal ID).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
  },
  {
    name: 'orrery_compose_proposals',
    description: 'Attempt to compose multiple registered proposals; refuses incompatible exclusivity groups or undeclared compatibility fail-closed with incompatible-scenario and selectable candidate futures (RFC9-40, REQ-012 S2).',
    inputSchema: {
      type: 'object',
      required: ['proposalIds'],
      properties: {
        proposalIds: { type: 'array', minItems: 1, items: { type: 'string' } },
        compatibilityMap: { type: 'object' },
      },
    },
  },
  {
    name: 'orrery_resolve_ref',
    description: 'Resolve a repo-relative file, file:line_number, or file:start-end line range against the pinned Orrery city snapshot (zero capability IDs required; SEC-5 fail-closed, never snaps to HEAD).',
    inputSchema: {
      type: 'object',
      required: ['ref'],
      properties: {
        ref: { type: 'string' },
        rev: { type: 'string' },
        view: {
          type: 'string',
          enum: ['home-capability', 'lines-of-code', 'code-maturity', 'dependency-cluster', 'directory-anatomy', 'component-architecture'],
        },
      },
    },
  },
  {
    name: 'orrery_render_story',
    description: 'Push an ordered file:line_number call-propagation story overlay onto the live Orrery city over SSE (RFC9-53 / RFC9-54).',
    inputSchema: {
      type: 'object',
      required: ['title', 'shorthand'],
      properties: {
        title: { type: 'string' },
        shorthand: { type: 'string' },
        rev: { type: 'string' },
        providerId: { type: 'string' },
        model: { type: 'string' },
      },
    },
  },
  {
    name: 'orrery_submit_otlp_trace',
    description:
      'Submit a standard OpenTelemetry OTLP JSON trace ({ resourceSpans } or Tempo { batches }) to compile into a synchronized floating flamegraph and chronological 3D runtime trace replay (REQ-orrery-map-surface-018, SEC-5 screened).',
    inputSchema: {
      type: 'object',
      required: ['trace'],
      properties: {
        trace: { type: 'object', description: 'Standard OTLP JSON trace payload containing resourceSpans or Tempo batches.' },
        title: { type: 'string' },
        sourceLabel: { type: 'string' },
        spanMapRules: {
          type: 'array',
          items: {
            type: 'object',
            required: ['match', 'path'],
            properties: {
              match: { type: 'string' },
              path: { type: 'string' },
              line: { type: 'integer', minimum: 1 },
            },
          },
        },
      },
    },
  },
  {
    name: 'orrery_import_tempo_trace',
    description:
      'Fetch an OpenTelemetry trace by traceId read-only from a loopback or tailnet Tempo server (SEC-1 confined) and replay it on the live Orrery city with floating flamegraph (REQ-orrery-map-surface-018).',
    inputSchema: {
      type: 'object',
      required: ['traceId'],
      properties: {
        traceId: { type: 'string', description: 'Hex OpenTelemetry traceId (16-64 hex chars).' },
        tempoUrl: { type: 'string', description: 'Optional loopback/tailnet Tempo base URL (defaults to ORRERY_TEMPO_URL).' },
        title: { type: 'string' },
      },
    },
  },
  {
    name: 'orrery_render_pr',
    description:
      'Render a Pull Request as shaded diff buildings against the target-branch city (REQ-orrery-map-surface-019). Accepts either local Git refs ({ baseRef, headRef } read-only via merge-base, zero execution SEC-3) or a structured { metadata, files } diff payload, plus optional LCOV/JSON line coverage. Computes automatic zero-exec static test-delta classifications, optional executed diff-line coverage, and Coupling blast radius across all 5 lenses.',
    inputSchema: {
      type: 'object',
      properties: {
        baseRef: { type: 'string', description: 'Target branch or Git ref (e.g. "main" or "origin/main").' },
        headRef: { type: 'string', description: 'PR head branch or fetched PR ref (e.g. "feat/my-pr" or "refs/pull/42/head").' },
        number: { type: 'integer', minimum: 1, description: 'Optional pull request number.' },
        title: { type: 'string', description: 'Optional PR title (defaults to head commit subject).' },
        author: { type: 'string', description: 'Optional PR author.' },
        externalUrl: { type: 'string', description: 'Optional non-authoritative external forge PR URL.' },
        files: {
          type: 'array',
          description: 'Optional structured PR file changes when not comparing local Git refs.',
          items: {
            type: 'object',
            required: ['path', 'status', 'additions', 'deletions'],
            properties: {
              path: { type: 'string' },
              previousPath: { type: 'string' },
              status: { type: 'string', enum: ['added', 'modified', 'deleted', 'renamed'] },
              additions: { type: 'integer', minimum: 0 },
              deletions: { type: 'integer', minimum: 0 },
              addedLines: { type: 'array', items: { type: 'integer', minimum: 1 } },
              imports: { type: 'array', items: { type: 'string' } },
              inlineTestsChanged: { type: 'boolean' },
            },
          },
        },
        lcov: { type: 'string', description: 'Optional raw LCOV line-coverage text to intersect over PR-added lines.' },
        coverage: { type: 'object', description: 'Optional structured { format: "lcov"|"json", rawLcov?, files?, sourceLabel?, evidenceRef? }.' },
      },
    },
  },
  {
    name: 'orrery_attach_pr_coverage',
    description:
      'Attach or clear an executed LCOV or JSON line-coverage artifact on a loaded PR so the Verification lens renders exact executed diff-line coverage (REQ-orrery-map-surface-019).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Loaded PR identifier (from orrery_render_pr or orrery_list_prs).' },
        lcov: { type: 'string', description: 'Raw LCOV text.' },
        files: { type: 'object', description: 'JSON coverage map { [path]: { coveredLines: number[], uncoveredLines: number[] } }.' },
        sourceLabel: { type: 'string' },
        evidenceRef: { type: 'string' },
        clear: { type: 'boolean', description: 'Set true to detach coverage and revert Verification lens to Unknown.' },
      },
    },
  },
  {
    name: 'orrery_list_prs',
    description: 'List all loaded Pull Requests, active PR summary (static test delta, executed diff coverage, blast radius), and available local Git refs.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'orrery_clear_pr',
    description: 'Clear the active Pull Request diff overlay (or delete a specific PR ID) to return the city to the normal target-branch view.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Optional specific PR ID to delete; omit to clear active PR overlay.' },
      },
    },
  },
  {
    name: 'orrery_get_timelapse_scope',
    description:
      'Inspect historical commit timeline under an explicitly declared commit range or stride (RFC6-16, RFC9-49, RFC9-57; zero silent downsampling; SEC-5-screened provenance & external forge URLs).',
    inputSchema: {
      type: 'object',
      properties: {
        fromCommit: { type: 'integer', minimum: 1 },
        toCommit: { type: 'integer', minimum: 1 },
        stride: { type: 'integer', minimum: 1 },
        changedOnly: { type: 'boolean' },
      },
    },
  },
  {
    name: 'orrery_get_timelapse_diff',
    description:
      'Compute deterministic A -> B historical visual diff & tabular parity rows between two commits using a range-scoped historical layout baseline without altering governed home baselines (REQ-013, RFC9-57).',
    inputSchema: {
      type: 'object',
      required: ['a', 'b'],
      properties: {
        a: { type: 'string' },
        b: { type: 'string' },
        view: {
          type: 'string',
          enum: ['home-capability', 'lines-of-code', 'code-maturity', 'dependency-cluster', 'directory-anatomy', 'component-architecture'],
        },
        lens: { type: 'string', enum: ['architecture', 'verification', 'maturity'] },
      },
    },
  },
] as const;

export const ORRERY_MCP_RESOURCES = [
  {
    uri: 'orrery://snapshot/summary',
    name: 'Active Orrery Snapshot Summary',
    description: 'Pinned revision, capabilities (including vacant unbuilt specs), and parcel counts for estimation grounding.',
    mimeType: 'application/json',
  },
  {
    uri: 'orrery://proposals/active',
    name: 'Active Proposed Work Outlines',
    description: 'Currently rendered hollow outline overlay and all registered candidate proposals.',
    mimeType: 'application/json',
  },
] as const;
