/**
 * Redirect URI rules. Registration accepts:
 * - https URLs,
 * - http only on loopback (localhost, 127.0.0.1, [::1]) for desktop and CLI tools,
 * - private-use schemes for native apps (e.g. cursor://...), except schemes that run code or
 *   read local files.
 * No fragments, no wildcards, no credentials.
 *
 * Matching at authorize time is exact string equality, with one exception required by OAuth 2.1
 * section 8.4.2: for loopback IP literals (127.0.0.1 and [::1]) the port may differ.
 */

const BLOCKED_SCHEMES = new Set([
  'javascript',
  'data',
  'file',
  'vbscript',
  'blob',
  'about',
  'filesystem',
  'view-source',
  'ws',
  'wss',
  'ftp',
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_IPS = new Set(['127.0.0.1', '[::1]']);
export const MAX_REDIRECT_URIS = 10;
const MAX_URI_LENGTH = 2000;

export function isAllowedRedirectUri(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_URI_LENGTH)
    return false;
  if (value.includes('*') || value.includes('#')) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (scheme === 'https') return url.hostname.length > 0;
  if (scheme === 'http') return LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  if (BLOCKED_SCHEMES.has(scheme)) return false;
  return /^[a-z][a-z0-9+.-]*$/.test(scheme);
}

/** True when `requested` is one of the client's registered redirect URIs. */
export function matchesRegisteredRedirectUri(requested: string, registered: readonly string[]) {
  if (registered.includes(requested)) return true;
  const req = safeUrl(requested);
  if (!req || req.protocol !== 'http:' || !LOOPBACK_IPS.has(req.hostname)) return false;
  return registered.some((r) => {
    const reg = safeUrl(r);
    return (
      reg !== null &&
      reg.protocol === 'http:' &&
      reg.hostname === req.hostname &&
      reg.pathname === req.pathname &&
      reg.search === req.search
    );
  });
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
