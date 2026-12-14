/**
 * Canonical MCP Tool & Resource schema definitions for Orrery.
 * Shared verbatim between the stdio MCP server (`mcp-server.mjs`) and the
 * loopback HTTP discovery endpoint (`GET /api/mcp/tools`).
 */
export const ORRERY_MCP_SERVER_INFO = {
  name: 'syzygy-orrery',
  version: '0.1.0',
  protocolVersion: '2024-11-05',
};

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
    inputSchema: {
      type: 'object',
      properties: {},
    },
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
        id: { type: 'string', description: 'Optional stable proposal ID (replaces existing proposal with same ID).' },
        title: { type: 'string', description: 'Short human-readable title for the proposed or in-progress work.' },
        summary: { type: 'string', description: 'Optional summary explaining the estimation scope and assumptions.' },
        workState: {
          type: 'string',
          enum: ['proposed', 'in-progress'],
          default: 'proposed',
          description: 'Default visual state: proposed (cyan blueprint wireframe) or in-progress (amber construction wireframe).',
        },
        statusTag: {
          type: 'string',
          enum: ['proposed', 'in-progress'],
          description: 'Canonical REQ-012 alias for workState ("proposed" | "in-progress").',
        },
        exclusivityGroup: {
          type: 'string',
          description: 'Optional RFC9-40 candidate-future exclusivity group (proposals in the same group are selectable one at a time, never silently unioned).',
        },
        author: { type: 'string', description: 'Originating agent or user identifier.' },
        model: { type: 'string', description: 'Model identifier providing the estimations (recorded as Inferred provenance; requires declared SEC-2 provider).' },
        providerId: { type: 'string', description: 'Declared SEC-2 egress provider ID authorizing model inference.' },
        endpointUrl: { type: 'string', description: 'Optional provider endpoint URL checked against declared allowedOrigin.' },
        rev: { type: 'string', description: 'Optional snapshot revision/evaluationId binding (refuses silent HEAD fallback).' },
        persist: {
          type: 'object',
          description: 'Optional VIS-6 / SEC-4 persistence descriptor (.syzygy/local/ session vs .syzygy/map/** governed).',
          properties: {
            targetRepoId: { type: 'string' },
            targetPath: { type: 'string' },
            storageScope: { type: 'string', enum: ['session-local', 'governed-map'] },
            adoptionRef: { type: 'string' },
            ownerConsentRef: { type: 'string' },
            expectedExistingDigest: { type: 'string' },
          },
        },
        baseRevision: { type: 'string', description: 'Git revision the estimations were made against (triggers skew notice if mismatched).' },
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          description: 'List of estimated proposed/in-progress modules, modifications, or capabilities to render as hollow outlines.',
          items: {
            type: 'object',
            required: ['kind'],
            properties: {
              id: { type: 'string', description: 'Optional item ID.' },
              kind: {
                type: 'string',
                enum: ['new-file', 'modify-file', 'new-capability'],
                description: 'new-file = full hollow cuboid; modify-file = hollow extension crown/sleeve on an existing building; new-capability = hollow scaffolds filling a vacant spec or outer-frontier wireframe district.',
              },
              path: { type: 'string', description: 'Repo-relative file path (required for new-file and modify-file).' },
              capabilityId: { type: 'string', description: 'Target capability slug (required for new-capability; optional placement hint for new-file).' },
              label: { type: 'string', description: 'Optional display label.' },
              nearPath: { type: 'string', description: 'Optional existing file path to co-locate a new-file when capabilityId is omitted.' },
              workState: { type: 'string', enum: ['proposed', 'in-progress'], description: 'Optional per-item workState override.' },
              statusTag: { type: 'string', enum: ['proposed', 'in-progress'], description: 'Canonical REQ-012 per-item alias for workState.' },
              estimatedLines: { type: 'number', minimum: 1, description: 'Estimated total lines of code (drives hollow height on the same scale as observed buildings).' },
              estimatedDeltaLines: { type: 'number', description: 'Estimated line delta for modify-file (positive = hollow extension crown atop building; negative = shrink target sleeve).' },
              estimatedFiles: { type: 'integer', minimum: 1, maximum: 8, description: 'Estimated module count for new-capability (default 3).' },
              language: { type: 'string', description: 'Optional language hint (rust, typescript, python, etc.).' },
              confidence: { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' },
              rationale: { type: 'string', description: 'Brief estimation rationale shown when the user clicks the hollow outline.' },
              estimatedImports: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optional estimated static import paths (existing or proposed) rendered as dashed blueprint arcs.',
              },
            },
          },
        },
      },
    },
  },
  {
    name: 'orrery_list_proposals',
    description: 'List all registered proposed/in-progress work overlays, their exclusivity groups, and which proposal is currently active on the Orrery canvas.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'orrery_activate_proposal',
    description: 'Activate an existing candidate proposal by ID (switching candidate futures cleanly per RFC9-40).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Proposal ID to activate.' },
      },
    },
  },
  {
    name: 'orrery_clear_proposed_work',
    description: 'Clear the active hollow outline overlay from the live Orrery city (or delete a specific proposal ID).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Optional proposal ID to clear; omit or pass "active" to clear the active overlay.' },
      },
    },
  },
  {
    name: 'orrery_compose_proposals',
    description: 'Attempt to compose multiple registered proposals; refuses incompatible exclusivity groups or undeclared compatibility fail-closed with incompatible-scenario and selectable candidate futures (RFC9-40, REQ-012 S2).',
    inputSchema: {
      type: 'object',
      required: ['proposalIds'],
      properties: {
        proposalIds: { type: 'array', minItems: 1, items: { type: 'string' } },
        compatibilityMap: { type: 'object', description: 'Optional map of proposalId -> mutually compatible proposal IDs.' },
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
        ref: { type: 'string', description: 'Coordinate such as core/engine/src/commit.rs:328 or core/engine/src/commit.rs:328-350.' },
        rev: { type: 'string', description: 'Optional historical snapshot revision/evaluationId to resolve against (refuses silent HEAD fallback).' },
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
        title: { type: 'string', description: 'Story title.' },
        shorthand: { type: 'string', description: 'Newline-separated "file:line_number # optional note" steps.' },
        rev: { type: 'string', description: 'Optional snapshot revision/evaluationId binding.' },
        providerId: { type: 'string', description: 'Optional declared SEC-2 provider ID.' },
        model: { type: 'string', description: 'Optional model provenance.' },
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
        fromCommit: { type: 'integer', minimum: 1, description: '1-based start commit index in declared range.' },
        toCommit: { type: 'integer', minimum: 1, description: '1-based end commit index in declared range.' },
        stride: { type: 'integer', minimum: 1, description: 'Declared commit stride (1 = every commit; never silently downsampled).' },
        changedOnly: { type: 'boolean', description: 'Optional declared diff-changed-only focus flag.' },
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
        a: { type: 'string', description: 'Base commit A (commit number or SHA).' },
        b: { type: 'string', description: 'Target commit B (commit number or SHA).' },
        view: {
          type: 'string',
          enum: ['home-capability', 'lines-of-code', 'code-maturity', 'dependency-cluster', 'directory-anatomy', 'component-architecture'],
        },
        lens: { type: 'string', enum: ['architecture', 'verification', 'maturity'] },
      },
    },
  },
];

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
];
