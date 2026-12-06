import * as fs from 'node:fs';
import * as path from 'node:path';
import { agentHome } from './run-dir.js';

/** The agent tool's credential file in a launched role's private home. `syzygy polaris` copies the operator's file there when it
 * starts the role (`prepareAgentHome`, polaris.ts) and removes the copy when the role's session ends (syzygy-7enq), so a stored run
 * keeps no credential. The rest of the home stays: the session-usage reader (session-usage.ts) reads the transcripts in it. */
export const AGENT_CREDENTIAL_FILE = '.credentials.json';

/** Where one role's credential copy lives, by the same home rule the supervisor and the session-usage reader use. */
export const agentCredentialPath = (run: string, role: string): string => path.join(agentHome(run, role), '.claude', AGENT_CREDENTIAL_FILE);

/** What became of one role's copy. `absent`: nothing stood at the path (never launched, or already removed). `failed`: the copy, if
 * any, may remain, for the reason given; the caller reports it and never counts it as removed. */
export type CredentialRemoval =
  | { readonly role: string; readonly outcome: 'removed' | 'absent' }
  | { readonly role: string; readonly outcome: 'failed'; readonly why: string };

const code = (cause: unknown): string => (cause as NodeJS.ErrnoException | undefined)?.code ?? 'unknown-error';

/** Remove one role's credential copy without reading it. The home and its `.claude` directory must be real directories: a symbolic
 * link or any other entry there is not followed. Whatever stands at the credential path itself (a file, or a link the session put
 * there) is unlinked, never followed; a directory there is refused. A file gone between the check and the unlink (another caller,
 * such as the supervisor's signal handler racing `--stop`, removed it) is `absent`, not a failure; anything standing at the path
 * again after the unlink is `failed`, never `removed`.
 *
 * Residuals (syzygy-7enq review findings 4 and 5): the caller asks tmux to kill each role's window first but does not wait for the
 * session's process to exit, so these checks hold for a quiescent home. A session that outlived the kill could write the file again
 * after the re-check, or swap `.claude` for a link between the check and the unlink (which could then delete, never disclose, a file
 * the link names). A run whose supervisor is killed outright (SIGKILL, a reboot) keeps its copies until `syzygy polaris --stop`. */
export function removeAgentCredential(run: string, role: string, unlink: (file: string) => void = fs.unlinkSync): CredentialRemoval {
  const home = agentHome(run, role);
  for (const dir of [home, path.join(home, '.claude')]) {
    let stat: fs.Stats;
    try { stat = fs.lstatSync(dir); } catch (cause) {
      if (code(cause) === 'ENOENT') return { role, outcome: 'absent' };
      return { role, outcome: 'failed', why: `${dir} cannot be read (${code(cause)})` };
    }
    if (!stat.isDirectory()) return { role, outcome: 'failed', why: `${dir} is not a directory (a link or special entry is not followed)` };
  }
  const file = agentCredentialPath(run, role);
  let stat: fs.Stats;
  try { stat = fs.lstatSync(file); } catch (cause) {
    if (code(cause) === 'ENOENT') return { role, outcome: 'absent' };
    return { role, outcome: 'failed', why: `${file} cannot be read (${code(cause)})` };
  }
  if (stat.isDirectory()) return { role, outcome: 'failed', why: `${file} is a directory` };
  try { unlink(file); } catch (cause) {
    if (code(cause) === 'ENOENT') return { role, outcome: 'absent' };
    return { role, outcome: 'failed', why: `${file} cannot be removed (${code(cause)})` };
  }
  try { fs.lstatSync(file); } catch (cause) {
    if (code(cause) === 'ENOENT') return { role, outcome: 'removed' };
    return { role, outcome: 'failed', why: `${file} cannot be read after removal (${code(cause)})` };
  }
  return { role, outcome: 'failed', why: `${file} stands again after removal` };
}

/** One line for the supervisor's screen or stdout: how many copies were removed, and every failure with its reason. */
export function credentialRemovalLine(removals: readonly CredentialRemoval[]): string {
  const removed = removals.filter((r) => r.outcome === 'removed').map((r) => r.role);
  const failed = removals.filter((r): r is Extract<CredentialRemoval, { outcome: 'failed' }> => r.outcome === 'failed');
  const head = removed.length === 0 ? 'no agent credential copy was left to remove' : `removed the agent credential copy from ${removed.join(', ')}`;
  return failed.length === 0 ? head : `${head}; NOT removed: ${failed.map((r) => `${r.role} (${r.why})`).join('; ')}`;
}
