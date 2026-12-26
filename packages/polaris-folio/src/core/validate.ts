// Fail-closed validator for Polaris Folio editions (PFOL-REQ-001, PFOL-REQ-002, PFOL-REQ-003).
// Checks schema structure, cross-references, file:line anchors, quotations, redacted-line exclusions,
// and SEC-5 secret screening over every authored string leaf.
import {
  FOLIO_EDITION_VERSION,
  type DiagramInput,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type SourceAnchor,
  type TextScreener,
  type ValidationCode,
  type ValidationDiagnostic,
  type ValidationResult,
} from './edition.js';

const REF_RE = /^([^:\s][^:]*):(\d+)(?:-(\d+))?$/u;

export interface ParsedRef {
  readonly file: string;
  readonly lines: readonly [number, number];
}

export function parseSourceRef(ref: string): ParsedRef | null {
  const match = REF_RE.exec(ref);
  if (match === null) return null;
  const file = match[1]!;
  const start = Number(match[2]);
  const end = match[3] !== undefined ? Number(match[3]) : start;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return null;
  return { file, lines: [start, end] };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isNonEmptyString = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;

/** Normalizes whitespace runs to a single space for exact quotation verification. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/** Verifies whether `quote` matches the cited lines (supporting `…` / `[…]` omission markers between words). */
export function quoteMatchesLines(quote: string, lines: readonly string[]): boolean {
  const hay = normalizeWhitespace(lines.join('\n'));
  const needle = normalizeWhitespace(quote);
  if (needle.length === 0) return false;
  if (needle === '[…]' || needle === '…') return false;
  const parts = needle.split(/\s*\[…\]\s*/u).filter((p) => p.length > 0);
  if (parts.length === 0) return false;
  let pos = 0;
  for (const part of parts) {
    const found = hay.indexOf(part, pos);
    if (found === -1) return false;
    pos = found + part.length;
  }
  return true;
}

export interface ValidateEditionOptions {
  /** Required fail-closed SEC-5 text screener. Omitting it fails closed unless `allowUnscreenedForUnitTests` is explicitly set. */
  readonly screenText?: TextScreener;
  /** Explicit escape hatch solely for pure schema unit tests that test non-secret diagnostics. */
  readonly allowUnscreenedForUnitTests?: boolean;
}

export function validateEdition(
  raw: unknown,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  options: ValidateEditionOptions = {},
): ValidationResult {
  const diagnostics: ValidationDiagnostic[] = [];
  const fail = (code: ValidationCode, path: string, message: string): void => {
    diagnostics.push({ code, path, message });
  };

  if (options.screenText === undefined && options.allowUnscreenedForUnitTests !== true) {
    fail('screener-missing', '$', 'SEC-5 text screener is required before validating or bundling an edition');
    return { ok: false, diagnostics };
  }

  let stringsScreened = 0;
  if (options.screenText !== undefined) {
    const screen = options.screenText;
    const walkStrings = (value: unknown, path: string): void => {
      if (typeof value === 'string') {
        stringsScreened += 1;
        const result = screen(path, value);
        if (result.matched) {
          const ids = result.detectors.length > 0 ? result.detectors.join(', ') : 'unspecified-detector';
          // SEC-5: never echo the matched secret value in diagnostics.
          fail('secret-detected', path, `Authored text matched SEC-5 secret detector(s): ${ids}`);
        }
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, index) => walkStrings(item, `${path}[${index}]`));
        return;
      }
      if (isRecord(value)) {
        for (const [k, v] of Object.entries(value)) {
          walkStrings(v, `${path}.${k}`);
        }
      }
    };
    walkStrings(raw, '$');
  }

  if (!isRecord(raw)) {
    fail('schema-invalid', '$', 'Edition root must be a JSON object');
    return { ok: false, diagnostics };
  }

  if (raw['version'] !== FOLIO_EDITION_VERSION) {
    fail('schema-invalid', '$.version', `Expected edition version ${FOLIO_EDITION_VERSION}, got ${JSON.stringify(raw['version'])}`);
  }

  let anchorsChecked = 0;
  let quotationsChecked = 0;

  const checkAnchor = (path: string, anchor: unknown): void => {
    if (!isRecord(anchor)) {
      fail('schema-invalid', path, 'Anchor must be an object with { file, lines: [start, end] }');
      return;
    }
    const file = anchor['file'];
    const lines = anchor['lines'];
    if (!isNonEmptyString(file)) {
      fail('schema-invalid', `${path}.file`, 'Anchor file must be a non-empty string');
      return;
    }
    if (!Array.isArray(lines) || lines.length !== 2 || !Number.isInteger(lines[0]) || !Number.isInteger(lines[1])) {
      fail('schema-invalid', `${path}.lines`, 'Anchor lines must be a 2-element integer tuple [start, end]');
      return;
    }
    const [start, end] = lines as [number, number];
    anchorsChecked += 1;
    const src = Object.hasOwn(sources, file) ? sources[file] : undefined;
    if (src === undefined) {
      fail('source-missing', `${path}.file`, `Referenced source file ${JSON.stringify(file)} is not in the pinned admitted set`);
      return;
    }
    if (start < 1 || end < start || end > src.lineCount) {
      fail('anchor-out-of-bounds', `${path}.lines`, `${file}:${start}-${end} is outside valid bounds 1..${src.lineCount}`);
      return;
    }
    const redacted = new Set(src.redactedLines);
    const hitRedacted: number[] = [];
    for (let ln = start; ln <= end; ln++) {
      if (redacted.has(ln)) hitRedacted.push(ln);
    }
    if (hitRedacted.length > 0) {
      fail('redacted-line-citation', `${path}.lines`, `${file}:${start}-${end} overlaps SEC-5 redacted line(s): ${hitRedacted.join(', ')}`);
      return;
    }
    const quote = anchor['quote'];
    if (quote !== undefined) {
      if (typeof quote !== 'string') {
        fail('schema-invalid', `${path}.quote`, 'Anchor quote must be a string when present');
      } else {
        quotationsChecked += 1;
        const slice = src.lines.slice(start - 1, end);
        if (!quoteMatchesLines(quote, slice)) {
          fail('quotation-mismatch', `${path}.quote`, `Quotation does not match pinned lines ${file}:${start}-${end}`);
        }
      }
    }
  };

  const checkRefString = (path: string, ref: unknown): void => {
    if (!isNonEmptyString(ref)) {
      fail('malformed-ref', path, 'Source ref must be a non-empty string in "file:start-end" form');
      return;
    }
    const parsed = parseSourceRef(ref);
    if (parsed === null) {
      fail('malformed-ref', path, `Malformed source ref ${JSON.stringify(ref)}; expected "path:line" or "path:start-end"`);
      return;
    }
    checkAnchor(path, parsed);
  };

  // Validate subject
  const subject = raw['subject'];
  if (!isRecord(subject)) {
    fail('schema-invalid', '$.subject', 'subject must be an object');
  } else {
    for (const field of ['name', 'shortName', 'tagline', 'commit', 'language'] as const) {
      if (!isNonEmptyString(subject[field])) {
        fail('schema-invalid', `$.subject.${field}`, `subject.${field} must be a non-empty string`);
      }
    }
    if (!Array.isArray(subject['facts'])) {
      fail('schema-invalid', '$.subject.facts', 'subject.facts must be an array');
    } else {
      subject['facts'].forEach((fact, idx) => {
        if (!isRecord(fact) || !isNonEmptyString(fact['label']) || !isNonEmptyString(fact['value'])) {
          fail('schema-invalid', `$.subject.facts[${idx}]`, 'Each fact requires non-empty label, value, and ref');
          return;
        }
        checkRefString(`$.subject.facts[${idx}].ref`, fact['ref']);
      });
    }
  }

  // Validate diagram helper returning valid node/edge id sets
  const validateDiagram = (path: string, diagram: unknown): { nodeIds: Set<string>; edgeIds: Set<string> } => {
    const nodeIds = new Set<string>();
    const edgeIds = new Set<string>();
    if (!isRecord(diagram)) {
      fail('schema-invalid', path, 'Diagram must be an object');
      return { nodeIds, edgeIds };
    }
    const kind = diagram['kind'];
    if (!isNonEmptyString(diagram['caption'])) {
      fail('schema-invalid', `${path}.caption`, 'Diagram caption must be a non-empty string');
    }
    if (kind === 'sequence') {
      const participants = diagram['participants'];
      const messages = diagram['messages'];
      if (!Array.isArray(participants) || participants.length < 2) {
        fail('schema-invalid', `${path}.participants`, 'Sequence diagram requires at least 2 participants');
      } else {
        participants.forEach((p, idx) => {
          if (!isRecord(p) || !isNonEmptyString(p['id']) || !isNonEmptyString(p['label'])) {
            fail('schema-invalid', `${path}.participants[${idx}]`, 'Participant requires non-empty id and label');
            return;
          }
          if (nodeIds.has(p['id'])) fail('duplicate-id', `${path}.participants[${idx}].id`, `Duplicate participant id ${JSON.stringify(p['id'])}`);
          nodeIds.add(p['id']);
        });
      }
      if (!Array.isArray(messages) || messages.length === 0) {
        fail('schema-invalid', `${path}.messages`, 'Sequence diagram requires at least 1 message');
      } else {
        messages.forEach((m, idx) => {
          if (!isRecord(m) || !isNonEmptyString(m['id']) || !isNonEmptyString(m['from']) || !isNonEmptyString(m['to']) || !isNonEmptyString(m['label'])) {
            fail('schema-invalid', `${path}.messages[${idx}]`, 'Sequence message requires id, from, to, and label');
            return;
          }
          if (edgeIds.has(m['id'])) fail('duplicate-id', `${path}.messages[${idx}].id`, `Duplicate message id ${JSON.stringify(m['id'])}`);
          edgeIds.add(m['id']);
          if (!nodeIds.has(m['from'])) fail('dangling-node-ref', `${path}.messages[${idx}].from`, `Unknown participant ${JSON.stringify(m['from'])}`);
          if (!nodeIds.has(m['to'])) fail('dangling-node-ref', `${path}.messages[${idx}].to`, `Unknown participant ${JSON.stringify(m['to'])}`);
        });
      }
      return { nodeIds, edgeIds };
    }

    if (kind !== 'flow' && kind !== 'tree' && kind !== 'state') {
      fail('schema-invalid', `${path}.kind`, `Unsupported diagram kind ${JSON.stringify(kind)}; expected flow, tree, state, or sequence`);
      return { nodeIds, edgeIds };
    }
    const nodes = diagram['nodes'];
    const edges = diagram['edges'];
    if (!Array.isArray(nodes) || nodes.length === 0) {
      fail('schema-invalid', `${path}.nodes`, 'Graph diagram requires at least 1 node');
    } else {
      nodes.forEach((n, idx) => {
        if (!isRecord(n) || !isNonEmptyString(n['id']) || !isNonEmptyString(n['label'])) {
          fail('schema-invalid', `${path}.nodes[${idx}]`, 'Diagram node requires non-empty id and label');
          return;
        }
        if (nodeIds.has(n['id'])) fail('duplicate-id', `${path}.nodes[${idx}].id`, `Duplicate node id ${JSON.stringify(n['id'])}`);
        nodeIds.add(n['id']);
      });
    }
    if (!Array.isArray(edges)) {
      fail('schema-invalid', `${path}.edges`, 'Graph diagram edges must be an array');
    } else {
      edges.forEach((e, idx) => {
        if (!isRecord(e) || !isNonEmptyString(e['from']) || !isNonEmptyString(e['to'])) {
          fail('schema-invalid', `${path}.edges[${idx}]`, 'Diagram edge requires non-empty from and to');
          return;
        }
        const eid = isNonEmptyString(e['id']) ? e['id'] : `e-${idx}`;
        if (edgeIds.has(eid)) fail('duplicate-id', `${path}.edges[${idx}].id`, `Duplicate edge id ${JSON.stringify(eid)}`);
        edgeIds.add(eid);
        if (!nodeIds.has(e['from'])) fail('dangling-node-ref', `${path}.edges[${idx}].from`, `Edge references unknown node ${JSON.stringify(e['from'])}`);
        if (!nodeIds.has(e['to'])) fail('dangling-node-ref', `${path}.edges[${idx}].to`, `Edge references unknown node ${JSON.stringify(e['to'])}`);
      });
    }
    return { nodeIds, edgeIds };
  };

  // Validate prelude
  const prelude = raw['prelude'];
  if (!isRecord(prelude)) {
    fail('schema-invalid', '$.prelude', 'prelude must be an object');
  } else {
    const ex = prelude['example'];
    if (!isRecord(ex) || !isNonEmptyString(ex['caption']) || !isNonEmptyString(ex['code'])) {
      fail('schema-invalid', '$.prelude.example', 'prelude.example requires caption, code, and ref');
    } else {
      checkRefString('$.prelude.example.ref', ex['ref']);
    }
    const beats = prelude['beats'];
    if (!Array.isArray(beats) || beats.length === 0) {
      fail('schema-invalid', '$.prelude.beats', 'prelude.beats must be a non-empty array');
    } else {
      beats.forEach((beat, idx) => {
        if (!isRecord(beat) || !isNonEmptyString(beat['title']) || !isNonEmptyString(beat['text'])) {
          fail('schema-invalid', `$.prelude.beats[${idx}]`, 'Each prelude beat requires title and text');
          return;
        }
        if (beat['diagram'] !== undefined) {
          const ids = validateDiagram(`$.prelude.beats[${idx}].diagram`, beat['diagram']);
          if (Array.isArray(beat['activeNodes'])) {
            beat['activeNodes'].forEach((id, k) => {
              if (typeof id !== 'string' || !ids.nodeIds.has(id)) {
                fail('dangling-node-ref', `$.prelude.beats[${idx}].activeNodes[${k}]`, `Unknown node id ${JSON.stringify(id)}`);
              }
            });
          }
          if (Array.isArray(beat['activeEdges'])) {
            beat['activeEdges'].forEach((id, k) => {
              if (typeof id !== 'string' || !ids.edgeIds.has(id)) {
                fail('dangling-edge-ref', `$.prelude.beats[${idx}].activeEdges[${k}]`, `Unknown edge/message id ${JSON.stringify(id)}`);
              }
            });
          }
        }
      });
    }
  }

  // Validate groups
  const groupIds = new Set<string>();
  const groups = raw['groups'];
  const scenesRaw = raw['scenes'];
  const totalViews = Array.isArray(scenesRaw) ? 1 + scenesRaw.length : 1;
  if (!Array.isArray(groups) || groups.length === 0) {
    fail('schema-invalid', '$.groups', 'groups must be a non-empty array');
  } else {
    let prevStart = -1;
    groups.forEach((g, idx) => {
      if (!isRecord(g) || !isNonEmptyString(g['id']) || !isNonEmptyString(g['label']) || !Number.isInteger(g['start'])) {
        fail('schema-invalid', `$.groups[${idx}]`, 'Each group requires id, label, and integer start');
        return;
      }
      if (groupIds.has(g['id'])) fail('duplicate-id', `$.groups[${idx}].id`, `Duplicate group id ${JSON.stringify(g['id'])}`);
      groupIds.add(g['id']);
      const start = g['start'] as number;
      if (start < 0 || start >= totalViews || start <= prevStart) {
        fail('schema-invalid', `$.groups[${idx}].start`, `Group start ${start} must be strictly ascending within 0..${totalViews - 1}`);
      }
      prevStart = start;
    });
  }

  // Pre-collect tension ids
  const tensionIds = new Set<string>();
  const tensionsRaw = raw['tensions'];
  if (tensionsRaw !== undefined) {
    if (!Array.isArray(tensionsRaw)) {
      fail('schema-invalid', '$.tensions', 'tensions must be an array when present');
    } else {
      tensionsRaw.forEach((t, idx) => {
        if (isRecord(t) && isNonEmptyString(t['id'])) {
          if (tensionIds.has(t['id'])) fail('duplicate-id', `$.tensions[${idx}].id`, `Duplicate tension id ${JSON.stringify(t['id'])}`);
          tensionIds.add(t['id']);
        }
      });
    }
  }

  // Validate scenes
  const sceneKeys = new Set<string>();
  if (!Array.isArray(scenesRaw) || scenesRaw.length === 0) {
    fail('schema-invalid', '$.scenes', 'scenes must be a non-empty array');
  } else {
    scenesRaw.forEach((sc, idx) => {
      const sp = `$.scenes[${idx}]`;
      if (!isRecord(sc)) {
        fail('schema-invalid', sp, 'Scene must be an object');
        return;
      }
      for (const field of ['key', 'group', 'label', 'takeaway', 'location', 'title'] as const) {
        if (!isNonEmptyString(sc[field])) {
          fail('schema-invalid', `${sp}.${field}`, `Scene ${field} must be a non-empty string`);
        }
      }
      if (isNonEmptyString(sc['key'])) {
        if (sceneKeys.has(sc['key'])) fail('duplicate-id', `${sp}.key`, `Duplicate scene key ${JSON.stringify(sc['key'])}`);
        sceneKeys.add(sc['key']);
      }
      if (isNonEmptyString(sc['group']) && !groupIds.has(sc['group'])) {
        fail('dangling-group-ref', `${sp}.group`, `Scene references unknown group ${JSON.stringify(sc['group'])}`);
      }
      checkAnchor(`${sp}.anchor`, sc['anchor']);
      if (sc['compare'] !== undefined) {
        if (!isRecord(sc['compare']) || !isNonEmptyString(sc['compare']['label'])) {
          fail('schema-invalid', `${sp}.compare`, 'compare requires label, file, and lines');
        } else {
          checkAnchor(`${sp}.compare`, sc['compare']);
        }
      }
      if (!Array.isArray(sc['prose']) || sc['prose'].length === 0 || sc['prose'].some((p) => !isNonEmptyString(p))) {
        fail('schema-invalid', `${sp}.prose`, 'Scene prose must be a non-empty array of strings');
      }
      let diagramIds: { nodeIds: Set<string>; edgeIds: Set<string> } | null = null;
      if (sc['diagram'] !== undefined) {
        diagramIds = validateDiagram(`${sp}.diagram`, sc['diagram']);
      }
      if (sc['scenarios'] !== undefined) {
        if (!Array.isArray(sc['scenarios'])) {
          fail('schema-invalid', `${sp}.scenarios`, 'scenarios must be an array');
        } else {
          const scenIds = new Set<string>();
          sc['scenarios'].forEach((s, si) => {
            const scp = `${sp}.scenarios[${si}]`;
            if (!isRecord(s) || !isNonEmptyString(s['id']) || !isNonEmptyString(s['label']) || !isNonEmptyString(s['note']) || !isRecord(s['state'])) {
              fail('schema-invalid', scp, 'Scenario requires id, label, anchor, state object, and note');
              return;
            }
            if (scenIds.has(s['id'])) fail('duplicate-id', `${scp}.id`, `Duplicate scenario id ${JSON.stringify(s['id'])}`);
            scenIds.add(s['id']);
            checkAnchor(`${scp}.anchor`, s['anchor']);
            if (s['predicateTrace'] !== undefined) {
              const pt = s['predicateTrace'];
              if (!isRecord(pt) || !isNonEmptyString(pt['predicate'])) {
                fail('schema-invalid', `${scp}.predicateTrace`, 'predicateTrace requires predicate, guardAnchor, and actionAnchor');
              } else {
                checkAnchor(`${scp}.predicateTrace.guardAnchor`, pt['guardAnchor']);
                checkAnchor(`${scp}.predicateTrace.actionAnchor`, pt['actionAnchor']);
              }
            }
            if (diagramIds !== null) {
              if (Array.isArray(s['activeNodes'])) {
                s['activeNodes'].forEach((id, k) => {
                  if (typeof id !== 'string' || !diagramIds!.nodeIds.has(id)) {
                    fail('dangling-node-ref', `${scp}.activeNodes[${k}]`, `Unknown node id ${JSON.stringify(id)}`);
                  }
                });
              }
              if (Array.isArray(s['activeEdges'])) {
                s['activeEdges'].forEach((id, k) => {
                  if (typeof id !== 'string' || !diagramIds!.edgeIds.has(id)) {
                    fail('dangling-edge-ref', `${scp}.activeEdges[${k}]`, `Unknown edge/message id ${JSON.stringify(id)}`);
                  }
                });
              }
            }
          });
        }
      }
      if (sc['asides'] !== undefined) {
        if (!Array.isArray(sc['asides'])) {
          fail('schema-invalid', `${sp}.asides`, 'asides must be an array');
        } else {
          sc['asides'].forEach((a, ai) => {
            if (!isRecord(a) || !isNonEmptyString(a['ask']) || !isNonEmptyString(a['answer'])) {
              fail('schema-invalid', `${sp}.asides[${ai}]`, 'Aside requires ask and answer');
              return;
            }
            if (a['anchor'] !== undefined) checkAnchor(`${sp}.asides[${ai}].anchor`, a['anchor']);
          });
        }
      }
      if (sc['tensionRef'] !== undefined) {
        if (!isNonEmptyString(sc['tensionRef']) || !tensionIds.has(sc['tensionRef'])) {
          fail('dangling-tension-ref', `${sp}.tensionRef`, `Unknown tensionRef ${JSON.stringify(sc['tensionRef'])}`);
        }
      }
    });
  }

  // Validate symbols
  const symbolsRaw = raw['symbols'];
  if (symbolsRaw !== undefined) {
    if (!isRecord(symbolsRaw)) {
      fail('schema-invalid', '$.symbols', 'symbols must be an object map');
    } else {
      for (const [name, info] of Object.entries(symbolsRaw)) {
        if (!isRecord(info) || !isNonEmptyString(info['kind']) || !isNonEmptyString(info['summary'])) {
          fail('schema-invalid', `$.symbols.${name}`, 'Symbol requires kind, summary, and ref');
          continue;
        }
        checkRefString(`$.symbols.${name}.ref`, info['ref']);
      }
    }
  }

  // Validate map
  const mapRaw = raw['map'];
  if (mapRaw !== undefined) {
    if (!isRecord(mapRaw)) {
      fail('schema-invalid', '$.map', 'map must be an object');
    } else {
      validateDiagram('$.map', { ...mapRaw, kind: 'flow' } as DiagramInput);
      if (Array.isArray(mapRaw['nodes'])) {
        mapRaw['nodes'].forEach((n, idx) => {
          if (isRecord(n) && n['scene'] !== undefined) {
            if (!isNonEmptyString(n['scene']) || !sceneKeys.has(n['scene'])) {
              fail('dangling-scene-ref', `$.map.nodes[${idx}].scene`, `Map node references unknown scene ${JSON.stringify(n['scene'])}`);
            }
          }
        });
      }
    }
  }

  // Validate tensions
  if (Array.isArray(tensionsRaw)) {
    tensionsRaw.forEach((t, idx) => {
      const tp = `$.tensions[${idx}]`;
      if (!isRecord(t) || !isNonEmptyString(t['id']) || !isNonEmptyString(t['title'])) {
        fail('schema-invalid', tp, 'Tension requires id, title, declared, reality, and scene');
        return;
      }
      if (!isRecord(t['declared']) || !isNonEmptyString(t['declared']['text'])) {
        fail('schema-invalid', `${tp}.declared`, 'Tension declared side requires text, file, and lines');
      } else {
        checkAnchor(`${tp}.declared`, t['declared']);
      }
      if (!isRecord(t['reality']) || !isNonEmptyString(t['reality']['text'])) {
        fail('schema-invalid', `${tp}.reality`, 'Tension reality side requires text, file, and lines');
      } else {
        checkAnchor(`${tp}.reality`, t['reality']);
      }
      if (!isNonEmptyString(t['scene']) || !sceneKeys.has(t['scene'])) {
        fail('dangling-scene-ref', `${tp}.scene`, `Tension references unknown scene ${JSON.stringify(t['scene'])}`);
      }
    });
  }

  // Validate unknowns
  const unknownsRaw = raw['unknowns'];
  if (unknownsRaw !== undefined) {
    if (!Array.isArray(unknownsRaw)) {
      fail('schema-invalid', '$.unknowns', 'unknowns must be an array');
    } else {
      unknownsRaw.forEach((u, idx) => {
        if (!isRecord(u) || !isNonEmptyString(u['text']) || !isNonEmptyString(u['reason'])) {
          fail('schema-invalid', `$.unknowns[${idx}]`, 'Unknown entry requires non-empty text and reason');
        }
      });
    }
  }

  // Validate self-checks
  const checksRaw = raw['checks'];
  if (checksRaw !== undefined) {
    if (!Array.isArray(checksRaw)) {
      fail('schema-invalid', '$.checks', 'checks must be an array');
    } else {
      const checkIds = new Set<string>();
      checksRaw.forEach((c, idx) => {
        const cp = `$.checks[${idx}]`;
        if (!isRecord(c) || !isNonEmptyString(c['id']) || !isNonEmptyString(c['prompt']) || !isNonEmptyString(c['explanation'])) {
          fail('schema-invalid', cp, 'Check requires id, prompt, choices, explanation, anchor, and scene');
          return;
        }
        if (checkIds.has(c['id'])) fail('duplicate-id', `${cp}.id`, `Duplicate check id ${JSON.stringify(c['id'])}`);
        checkIds.add(c['id']);
        checkAnchor(`${cp}.anchor`, c['anchor']);
        if (!isNonEmptyString(c['scene']) || !sceneKeys.has(c['scene'])) {
          fail('dangling-scene-ref', `${cp}.scene`, `Check references unknown scene ${JSON.stringify(c['scene'])}`);
        }
        if (!Array.isArray(c['choices']) || c['choices'].length < 2) {
          fail('invalid-check-choices', `${cp}.choices`, 'Check requires at least 2 choices');
        } else {
          let correctCount = 0;
          const choiceIds = new Set<string>();
          c['choices'].forEach((ch, ci) => {
            if (!isRecord(ch) || !isNonEmptyString(ch['id']) || !isNonEmptyString(ch['label'])) {
              fail('invalid-check-choices', `${cp}.choices[${ci}]`, 'Choice requires non-empty id and label');
              return;
            }
            if (choiceIds.has(ch['id'])) fail('duplicate-id', `${cp}.choices[${ci}].id`, `Duplicate choice id ${JSON.stringify(ch['id'])}`);
            choiceIds.add(ch['id']);
            if (ch['correct'] === true) correctCount += 1;
          });
          if (correctCount !== 1) {
            fail('invalid-check-choices', `${cp}.choices`, `Check must have exactly 1 correct choice, got ${correctCount}`);
          }
        }
        if (c['predicateTrace'] !== undefined) {
          const pt = c['predicateTrace'];
          if (!isRecord(pt) || !isNonEmptyString(pt['predicate'])) {
            fail('schema-invalid', `${cp}.predicateTrace`, 'predicateTrace requires predicate, guardAnchor, and actionAnchor');
          } else {
            checkAnchor(`${cp}.predicateTrace.guardAnchor`, pt['guardAnchor']);
            checkAnchor(`${cp}.predicateTrace.actionAnchor`, pt['actionAnchor']);
          }
        }
      });
    }
  }

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics };
  }

  return {
    ok: true,
    edition: raw as unknown as PolarisFolioEditionInput,
    stats: {
      scenes: (scenesRaw as unknown[]).length,
      anchorsChecked,
      quotationsChecked,
      stringsScreened,
    },
  };
}
