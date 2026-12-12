// The storage CLI uses the same admission policy even when called without the UI.
import { readFileSync } from 'node:fs';
import { screenWorkItemTitle } from '../../../packages/three-surface-poc-core/dist/work-item-titles.js';

try {
  const rows = JSON.parse(readFileSync(0, 'utf8'));
  for (const [s, p, , o] of rows) {
    for (const term of [s, p, o]) {
      if (!('text' in screenWorkItemTitle(term))) process.exit(1);
    }
  }
} catch {
  process.exit(1);
}
