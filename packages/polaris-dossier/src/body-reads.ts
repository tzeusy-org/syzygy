import path from 'node:path';
import { openPinnedObjectReader, type PinnedObjectReader, type PinnedObjectReaderOptions, type VerifiedBlob } from './git-object-reader.js';

/** Single-blob reads through one pinned reader on a clone (syzygy-5dhm.138, syzygy-5dhm.141). */
export interface BodyReads {
  /** The blob at `path`, exactly as `readBlobs([path])` on the same reader returns it or refuses it. Await each read before the next:
   * a session's reads share one store and one per-call budget, reset at each read, so reads in flight together would charge each other. */
  readonly read: (path: string) => Promise<VerifiedBlob>;
  /** Closes the session's store, if one was opened. */
  readonly close: () => Promise<void>;
}

/** One reader whose object bound is `maxObjectBytes`, on the clone at `clonePath`, read one blob per call. Where the reader offers a blob
 * session, every call goes through one session, which opens the object store once and still re-hashes each blob's way down from the
 * pinned commit under a fresh per-call budget; otherwise each call is `readBlobs([path])`. What either returns or refuses is the same,
 * and the bound is the reader's own: readers of different bounds never share a session. */
export function openBoundBodyReads(
  openReader: ((options: PinnedObjectReaderOptions) => PinnedObjectReader) | undefined, clonePath: string, pinned: string, maxObjectBytes: number,
): BodyReads {
  const reader = (openReader ?? openPinnedObjectReader)({ gitDir: path.join(clonePath, '.git'), revision: pinned, maxObjectBytes });
  const session = reader.openBlobSession?.();
  if (session === undefined) return { read: async (blobPath) => (await reader.readBlobs([blobPath]))[0]!, close: async () => undefined };
  return { read: (blobPath) => session.readBlob(blobPath), close: () => session.close() };
}

/** Runs `body` with reads of its own when the caller shares none, closing them after; with the caller's `read` when it does. */
export async function withBodyReads<T>(
  shared: ((path: string) => Promise<VerifiedBlob>) | undefined, open: () => BodyReads, body: (read: (path: string) => Promise<VerifiedBlob>) => Promise<T>,
): Promise<T> {
  if (shared !== undefined) return body(shared);
  const own = open();
  try { return await body(own.read); } finally { await own.close(); }
}
