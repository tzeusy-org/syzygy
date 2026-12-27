#!/usr/bin/env node
/**
 * Zero-dependency Model Context Protocol (MCP) JSON-RPC 2.0 stdio server for Orrery.
 *
 * Allows any MCP-capable LLM (Claude, Gemini, Codex, Cursor, etc.) to:
 *   - Emit estimated proposed / in-progress work as 3D hollow wireframe outlines
 *     (`orrery_render_proposed_work`) rendered live via SSE
 *   - Switch candidate futures or clear overlays (`orrery_list_proposals`,
 *     `orrery_activate_proposal`, `orrery_clear_proposed_work`)
 *   - Ground estimations against live capabilities / vacant specs / file:line coords
 *     (`orrery_resolve_ref`, `orrery://snapshot/summary`)
 *   - Push file:line_number stories (`orrery_render_story`)
 *
 * Connects to the configured Orrery server (`ORRERY_SERVER_URL`, default
 * `http://127.0.0.1:4173`), restricted fail-closed to loopback, `100.64.0.0/10`
 * CGNAT IPv4, or `*.ts.net` / `*.tailscale.net` hostnames (`SEC-1` outbound
 * destination validation — distinct from the daemon's local Tailscale interface bind check).
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedResponseText, validateLoopbackOrTailnetUrl } from '../../packages/orrery-core/dist/index.js';
import { ORRERY_MCP_RESOURCES, ORRERY_MCP_SERVER_INFO, ORRERY_MCP_TOOLS } from '../syzygy/dist/orrery/mcp-schema.js';

const SERVER_URL = (process.env.ORRERY_SERVER_URL || process.env.ORRERY_BASE_URL || 'http://127.0.0.1:4173').replace(/\/+$/u, '');
const CREDENTIAL_FILE = (process.env.ORRERY_CREDENTIAL_FILE || '').trim();
const RAW_ENV_TOKEN = (process.env.ORRERY_AUTH_TOKEN || '').trim();
const ENV_TOKEN = /^\$\{[^}]+\}$/u.test(RAW_ENV_TOKEN) ? '' : RAW_ENV_TOKEN;
const AUTH_TOKEN =
  ENV_TOKEN ||
  (CREDENTIAL_FILE && existsSync(CREDENTIAL_FILE) ? readFileSync(CREDENTIAL_FILE, 'utf8').trim() : '');

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_FRAME_BYTES = 4 * 1024 * 1024;
const MAX_QUEUED_BUFFER_BYTES = 16 * 1024 * 1024;
const HTTP_TIMEOUT_MS = 15_000;

function safeIdSegment(raw, label = 'id') {
  const s = String(raw ?? '').trim();
  if (!s || s === '.' || s === '..' || s.includes('/') || s.includes('\\') || /[\u0000-\u001f]/u.test(s)) {
    throw new Error(`Invalid ${label}: must be a single non-empty identifier segment.`);
  }
  return encodeURIComponent(s);
}

async function httpJson(path, init = {}) {
  const urlCheck = validateLoopbackOrTailnetUrl(SERVER_URL, {
    label: 'ORRERY_SERVER_URL',
    allowTailnetCgnatHttp: true,
    forbidQueryAndHash: true,
  });
  if (!urlCheck.ok) {
    throw new Error(`SEC-1 fail-closed: ${urlCheck.reason}`);
  }
  const headers = { ...(init.headers || {}) };
  if (AUTH_TOKEN) {
    headers.Authorization = `Bearer ${AUTH_TOKEN}`;
  }
  const res = await fetch(`${urlCheck.url}${path}`, {
    ...init,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const text = await readBoundedResponseText(res, MAX_RESPONSE_BYTES, 'Orrery server response');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

async function callTool(name, args = {}) {
  if (name === 'orrery_submit_domain_classifier') {
    const res = await httpJson('/api/classifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }],
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              minClassificationBar: res.data.minClassificationBar,
              coverage: res.data.coverage,
              warnings: res.data.warnings,
              guidance: res.data.guidance,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_get_classification_status') {
    const res = await httpJson('/api/classifier');
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_set_classification_bar') {
    const res = await httpJson('/api/settings/classification-bar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ minBar: args.minBar, adoptionRef: args.adoptionRef }),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_submit_snapshot') {
    const res = await httpJson('/api/snapshots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_render_proposed_work') {
    const res = await httpJson('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error || JSON.stringify(res.data)}` }],
      };
    }
    const r = res.data.rendered;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              proposalId: r.id,
              title: r.title,
              scenarioContext: r.scenarioContext,
              baseEvaluationId: r.baseEvaluationId,
              workState: r.workState,
              exclusivityGroup: r.exclusivityGroup,
              rendersSolid: r.rendersSolid,
              allowedGreen: r.allowedGreen,
              altersObservedTruth: r.altersObservedTruth,
              anchorsHomeGeography: r.anchorsHomeGeography,
              mutatesExecutionState: r.mutatesExecutionState,
              baseRevision: r.provenance.baseRevision,
              epistemicLabel: r.provenance.epistemicLabel,
              summaryStats: r.summaryStats,
              wireframeDistricts: r.wireframeDistricts,
              tabularRows: r.tabularRows,
              ...(res.data.persisted ? { persisted: res.data.persisted } : {}),
              placedItems: r.hollowBuildings.map((h) => ({
                id: h.id,
                kind: h.kind,
                status: h.status,
                path: h.path,
                districtLabel: h.districtLabel,
                estimatedLines: h.estimatedLines,
                estimatedDeltaLines: h.estimatedDeltaLines,
                detail: h.detail,
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_list_proposals') {
    const res = await httpJson('/api/proposals');
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              activeProposalId: res.data.activeProposalId,
              snapshotRevision: res.data.snapshotRevision,
              proposals: res.data.proposals.map((p) => ({
                id: p.rendered.id,
                preset: p.preset,
                title: p.rendered.title,
                workState: p.rendered.workState,
                exclusivityGroup: p.rendered.exclusivityGroup,
                summaryStats: p.rendered.summaryStats,
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_activate_proposal') {
    const id = safeIdSegment(args.id, 'proposal id');
    const res = await httpJson(`/api/proposals/${id}/activate`, { method: 'POST' });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return {
      content: [{ type: 'text', text: JSON.stringify({ ok: true, activeProposalId: res.data.activeProposalId, title: res.data.rendered.title }, null, 2) }],
    };
  }

  if (name === 'orrery_clear_proposed_work') {
    const id = safeIdSegment(args.id || 'active', 'proposal id');
    const res = await httpJson(`/api/proposals/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return {
      content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }],
    };
  }

  if (name === 'orrery_compose_proposals') {
    const res = await httpJson('/api/proposals/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_resolve_ref') {
    const qs = new URLSearchParams({ ref: String(args.ref || '') });
    if (args.view) qs.set('view', String(args.view));
    if (args.rev) qs.set('rev', String(args.rev));
    const res = await httpJson(`/api/resolve?${qs.toString()}`);
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_render_story') {
    const res = await httpJson('/api/stories/shorthand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: String(args.title || 'MCP Story'),
        text: String(args.shorthand || ''),
        author: 'mcp-agent',
        rev: args.rev ? String(args.rev) : undefined,
        providerId: args.providerId ? String(args.providerId) : undefined,
        model: args.model ? String(args.model) : undefined,
      }),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `Error (${res.status}): ${res.data?.error}` }] };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              storyId: res.data.rendered.id,
              baseEvaluationId: res.data.rendered.baseEvaluationId,
              resolvedStepCount: res.data.rendered.resolvedStepCount,
              unresolvedStepCount: res.data.rendered.unresolvedStepCount,
              tabularRows: res.data.rendered.tabularRows,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_submit_otlp_trace') {
    const res = await httpJson('/api/traces/otlp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    const t = res.data.trace;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              traceId: t.traceId,
              id: t.id,
              spanCount: t.spanCount,
              mappedObservedCount: t.mappedObservedCount,
              mappedInferredCount: t.mappedInferredCount,
              externalUnmappedCount: t.externalUnmappedCount,
              errorSpanCount: t.errorSpanCount,
              timingUnknownSpanCount: t.timingUnknownSpanCount ?? 0,
              totalDurationUnknown: t.totalDurationUnknown === true,
              ambiguousParentLinkCount: t.ambiguousParentLinkCount ?? 0,
              sec5WithheldCount: t.sec5WithheldCount,
              provenanceDisclosure: t.provenanceDisclosure,
              tabularRows: t.tabularRows,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_import_tempo_trace') {
    const res = await httpJson('/api/traces/tempo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_render_pr') {
    const res = await httpJson('/api/prs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    const pr = res.data.pr;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              id: pr.id,
              metadata: pr.metadata,
              baseEvaluation: pr.baseEvaluation,
              ...(res.data.targetRevisionMatch !== undefined ? { targetRevisionMatch: res.data.targetRevisionMatch } : {}),
              ...(res.data.targetRevisionStatus !== undefined ? { targetRevisionStatus: res.data.targetRevisionStatus } : {}),
              ...(res.data.targetRevisionNote ? { targetRevisionNote: res.data.targetRevisionNote } : {}),
              summary: pr.summary,
              ...(pr.summary?.parseFailureCount ? { parseFailureCount: pr.summary.parseFailureCount } : {}),
              blastRadiusCallers: pr.blastRadiusCallers,
              tabularRows: pr.tabularRows,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_attach_pr_coverage') {
    const id = safeIdSegment(args.id, 'PR id');
    const res = await httpJson(`/api/prs/${id}/coverage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    const pr = res.data.pr;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              id: pr.id,
              baseEvaluation: pr.baseEvaluation,
              ...(res.data.targetRevisionMatch !== undefined ? { targetRevisionMatch: res.data.targetRevisionMatch } : {}),
              ...(res.data.targetRevisionStatus !== undefined ? { targetRevisionStatus: res.data.targetRevisionStatus } : {}),
              ...(res.data.targetRevisionNote ? { targetRevisionNote: res.data.targetRevisionNote } : {}),
              summary: pr.summary,
              tabularRows: pr.tabularRows,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'orrery_list_prs') {
    const res = await httpJson('/api/prs');
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_clear_pr') {
    const target = args.id ? `/api/prs/${safeIdSegment(args.id, 'PR id')}` : '/api/prs';
    const res = await httpJson(target, { method: 'DELETE' });
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_get_timelapse_scope') {
    const qs = new URLSearchParams();
    if (args.fromCommit !== undefined) qs.set('fromCommit', String(args.fromCommit));
    if (args.toCommit !== undefined) qs.set('toCommit', String(args.toCommit));
    if (args.stride !== undefined) qs.set('stride', String(args.stride));
    if (args.changedOnly !== undefined) qs.set('changedOnly', String(Boolean(args.changedOnly)));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await httpJson(`/api/timelapse${suffix}`);
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  if (name === 'orrery_get_timelapse_diff') {
    const qs = new URLSearchParams({ a: String(args.a || ''), b: String(args.b || '') });
    if (args.view) qs.set('view', String(args.view));
    if (args.lens) qs.set('lens', String(args.lens));
    const res = await httpJson(`/api/timelapse/diff?${qs.toString()}`);
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] };
  }

  return { isError: true, content: [{ type: 'text', text: `Unknown tool "${name}"` }] };
}

async function readResource(uri) {
  if (uri === 'orrery://snapshot/summary') {
    const [snapRes, viewRes, clsRes] = await Promise.all([
      httpJson('/api/snapshot'),
      httpJson('/api/views/home-capability'),
      httpJson('/api/classifier'),
    ]);
    if (!snapRes.ok || !viewRes.ok) {
      throw new Error('Failed to fetch snapshot summary from Orrery server');
    }
    const snap = snapRes.data;
    const view = viewRes.data;
    const payload = {
      projectId: snap.projectId,
      projectName: snap.projectName,
      snapshotRevision: snap.evaluation.snapshotRevision,
      asOfInstant: snap.evaluation.asOfInstant,
      aggregates: view.aggregates,
      classification: clsRes.ok ? clsRes.data : null,
      capabilities: snap.capabilities.map((c) => {
        const dist = view.districts.find((d) => d.capabilityId === c.id);
        return {
          id: c.id,
          name: c.name,
          vacantSpec: dist?.vacantSpec ?? true,
          buildingCount: dist?.buildingCount ?? 0,
        };
      }),
    };
    return {
      contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) }],
    };
  }
  if (uri === 'orrery://proposals/active') {
    const res = await httpJson('/api/proposals');
    if (!res.ok) throw new Error('Failed to fetch active proposals from Orrery server');
    // SEC-5: expose ONLY screened rendered proposal objects, never raw unscreened inputs!
    const safePayload = {
      activeProposalId: res.data.activeProposalId,
      snapshotRevision: res.data.snapshotRevision,
      proposals: (res.data.proposals || []).map((p) => ({
        preset: p.preset,
        rendered: p.rendered,
      })),
    };
    return {
      contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(safePayload, null, 2) }],
    };
  }
  throw new Error(`Unknown resource URI: ${uri}`);
}

export async function handleMcpMessage(msg) {
  const { id, method, params } = msg || {};
  if (!method) return null;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null; // Notifications expect no response.
  }

  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || ORRERY_MCP_SERVER_INFO.protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: ORRERY_MCP_SERVER_INFO.name,
            version: ORRERY_MCP_SERVER_INFO.version,
          },
        },
      };
    }
    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: ORRERY_MCP_TOOLS } };
    }
    if (method === 'tools/call') {
      const result = await callTool(params?.name, params?.arguments || {});
      return { jsonrpc: '2.0', id, result };
    }
    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: ORRERY_MCP_RESOURCES } };
    }
    if (method === 'resources/read') {
      const result = await readResource(String(params?.uri || ''));
      return { jsonrpc: '2.0', id, result };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

// Dual-framing stdio runner (supports both newline-delimited JSON-RPC and Content-Length framed MCP).
const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
})();
if (isMain) {
  let buf = Buffer.alloc(0);
  let useContentLength = false;

  const writeResponse = (resp) => {
    if (!resp) return;
    const json = JSON.stringify(resp);
    if (useContentLength) {
      const byteLen = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  };

  const drainBuffer = async () => {
    while (buf.length > 0) {
      const headStr = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8');
      if (/^[A-Za-z][A-Za-z0-9-]*:\s/u.test(headStr)) {
        useContentLength = true;
        const sepIdx = buf.indexOf('\r\n\r\n');
        if (sepIdx < 0) {
          if (buf.length > 16 * 1024) {
            buf = Buffer.alloc(0);
            writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'MCP header block exceeded 16 KiB cap.' } });
          }
          return;
        }
        const header = buf.subarray(0, sepIdx).toString('utf8');
        const m = /(?:^|\r\n)Content-Length:\s*(\d+)/iu.exec(header);
        if (!m) {
          buf = buf.subarray(sepIdx + 4);
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Missing Content-Length header.' } });
          continue;
        }
        const len = Number.parseInt(m[1], 10);
        if (!Number.isSafeInteger(len) || len < 0 || len > MAX_FRAME_BYTES) {
          buf = Buffer.alloc(0);
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `Invalid or oversize Content-Length: ${len}` } });
          return;
        }
        const bodyStart = sepIdx + 4;
        if (buf.length < bodyStart + len) return;
        const bodyText = buf.subarray(bodyStart, bodyStart + len).toString('utf8');
        buf = buf.subarray(bodyStart + len);
        try {
          const msg = JSON.parse(bodyText);
          writeResponse(await handleMcpMessage(msg));
        } catch (err) {
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(err) } });
        }
      } else {
        const nlIdx = buf.indexOf(0x0a);
        if (nlIdx < 0) {
          if (buf.length > MAX_FRAME_BYTES) {
            buf = Buffer.alloc(0);
            writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `MCP frame exceeded ${MAX_FRAME_BYTES} byte cap.` } });
          }
          return;
        }
        if (nlIdx > MAX_FRAME_BYTES) {
          buf = buf.subarray(nlIdx + 1);
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `MCP frame exceeded ${MAX_FRAME_BYTES} byte cap.` } });
          continue;
        }
        const line = buf.subarray(0, nlIdx).toString('utf8').trim();
        buf = buf.subarray(nlIdx + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          writeResponse(await handleMcpMessage(msg));
        } catch (err) {
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(err) } });
        }
      }
    }
  };

  let chain = Promise.resolve();
  process.stdin.on('data', (chunk) => {
    // Bound total unread queue immediately before asynchronous drain so slow calls cannot grow heap unbounded (`Codex M7`).
    if (buf.length + chunk.length > MAX_QUEUED_BUFFER_BYTES) {
      buf = Buffer.alloc(0);
      writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `MCP queued buffer exceeded ${MAX_QUEUED_BUFFER_BYTES} byte cap.` } });
      return;
    }
    buf = Buffer.concat([buf, chunk]);
    chain = chain.then(drainBuffer);
  });
}
