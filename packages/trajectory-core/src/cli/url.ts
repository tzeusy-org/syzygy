/**
 * Pure URL sanitization leaf module (zero imports — avoids cycles between paths.ts and screen.ts).
 * Strips credentials, tokens, queries, fragments, and trailing slashes from a remote Git URL
 * before embedding it in HTML, JSON, or RDF.
 * Supports https://, http://, ssh://[user@]host/path, and SCP git@host:path.
 */
export function sanitizeRepoUrl(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  const scpMatch = /^git@([A-Za-z0-9.-]+):([^/].*)$/i.exec(trimmed);
  if (scpMatch) {
    const host = scpMatch[1]!;
    const pathPart = scpMatch[2]!;
    if (pathPart.includes('@') || pathPart.includes('?') || pathPart.includes('#')) return undefined;
    candidate = `https://${host}/${pathPart}`;
  } else if (/^ssh:\/\//i.test(trimmed)) {
    try {
      const sshParsed = new URL(trimmed);
      if (!sshParsed.hostname || !/^[A-Za-z0-9.-]+$/.test(sshParsed.hostname)) return undefined;
      candidate = `https://${sshParsed.hostname}${sshParsed.pathname}`;
    } catch {
      return undefined;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname || !/^[A-Za-z0-9.-]+$/.test(parsed.hostname)) return undefined;
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') return undefined;
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return undefined;
  }
}
