/**
 * OAuth Client ID Metadata Documents (draft-ietf-oauth-client-id-metadata-document), the client
 * registration method the MCP spec (2026-07-28) prefers: the client_id is an https URL that serves
 * the client's metadata. We fetch it on every authorize request, so a client cannot keep redirect
 * URIs it has since removed.
 *
 * The fetch is the one place this server requests a URL chosen by someone else, so it is locked
 * down against SSRF: https only, port 443 only, every resolved address must be public (checked in
 * the socket's DNS lookup, so DNS rebinding cannot swap it), no redirects, 5 s timeout, 5 KB cap.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { isAllowedRedirectUri, MAX_REDIRECT_URIS } from './redirect-uri';

export interface ClientMetadata {
  clientId: string;
  name: string;
  redirectUris: string[];
}

export type ClientMetadataFetcher = (url: URL) => Promise<unknown>;

export class ClientMetadataError extends Error {}

const MAX_BYTES = 5 * 1024;
const TIMEOUT_MS = 5000;

/** True when a client_id should be treated as a metadata document URL. */
export function isMetadataDocumentClientId(clientId: string): boolean {
  return clientId.startsWith('https://');
}

/** Parse and check a URL-formatted client_id before any network request is made. */
export function parseMetadataDocumentUrl(clientId: string): URL | null {
  if (clientId.length > 500) return null;
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null;
  if (url.port && url.port !== '443') return null;
  if (url.pathname === '/' || url.pathname === '') return null;
  // The draft forbids dot segments; URL() would silently remove them, so compare with the input.
  if (url.href !== clientId) return null;
  if (isIP(url.hostname.replace(/^\[|\]$/g, ''))) return null;
  return url;
}

/** Validate a fetched document against its URL. */
export function validateClientMetadata(url: URL, doc: unknown): ClientMetadata {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new ClientMetadataError('Client metadata is not a JSON object.');
  }
  const d = doc as Record<string, unknown>;
  if (d.client_id !== url.href) {
    throw new ClientMetadataError('Client metadata client_id does not match its URL.');
  }
  const name = typeof d.client_name === 'string' ? d.client_name.trim().slice(0, 100) : '';
  if (!name) throw new ClientMetadataError('Client metadata has no client_name.');
  const uris = d.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > MAX_REDIRECT_URIS ||
    !uris.every(isAllowedRedirectUri)
  ) {
    throw new ClientMetadataError('Client metadata has missing or unsupported redirect_uris.');
  }
  const auth = d.token_endpoint_auth_method;
  if (auth !== undefined && auth !== 'none') {
    // We only support public clients; private_key_jwt would need a JWKS fetch we do not do.
    throw new ClientMetadataError('Only token_endpoint_auth_method "none" is supported.');
  }
  return { clientId: url.href, name, redirectUris: uris as string[] };
}

// ---------------------------------------------------------------------------
// Network fetch with SSRF protection
// ---------------------------------------------------------------------------

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['::', 96], // IPv4-compatible (deprecated), e.g. ::127.0.0.1
  ['2001::', 32], // Teredo
  ['2002::', 16], // 6to4
  // IPv4-mapped addresses (::ffff:a.b.c.d) are matched by the IPv4 rules above.
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

export function isPublicAddress(address: string, family: 4 | 6): boolean {
  return !blocked.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    const list = addresses as LookupAddress[];
    const bad =
      list.length === 0 || list.some((a) => !isPublicAddress(a.address, a.family as 4 | 6));
    if (bad) {
      return callback(new ClientMetadataError('Client metadata host is not public.'), '', 4);
    }
    if (options.all)
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

interface FetchedDocument {
  doc: unknown;
  /** Seconds the document may be reused, from Cache-Control (0 for no-store / no-cache). */
  maxAge: number | null;
}

/** max-age from a Cache-Control header; 0 when the response must not be reused. */
export function cacheSeconds(header: string | undefined): number | null {
  if (!header) return null;
  const v = header.toLowerCase();
  if (/(^|,)\s*(no-store|no-cache|private)\s*(,|$)/.test(v)) return 0;
  const m = /(^|,)\s*max-age\s*=\s*"?(\d+)"?/.exec(v);
  return m ? Number(m[2]) : null;
}

/** GET the document with the guard rails above, return parsed JSON and its cache lifetime. */
const fetchDocument = (url: URL): Promise<FetchedDocument> =>
  new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'context-bridge-oauth' },
        lookup: publicOnlyLookup,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new ClientMetadataError('Client metadata could not be fetched.'));
        }
        const type = (res.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
        if (type !== 'application/json' && !type.endsWith('+json')) {
          res.resume();
          return reject(new ClientMetadataError('Client metadata is not served as JSON.'));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy(new ClientMetadataError('Client metadata is too large.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve({
              doc: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              maxAge: cacheSeconds(res.headers['cache-control']),
            });
          } catch {
            reject(new ClientMetadataError('Client metadata is not valid JSON.'));
          }
        });
        res.on('error', () =>
          reject(new ClientMetadataError('Client metadata could not be fetched.')),
        );
      },
    );
    // `timeout` above is an idle timeout only; this caps the whole request, so a server that
    // drips one byte at a time cannot hold the connection open.
    const deadline = setTimeout(
      () => req.destroy(new ClientMetadataError('Client metadata timed out.')),
      TIMEOUT_MS,
    );
    req.on('close', () => clearTimeout(deadline));
    req.on('timeout', () => req.destroy(new ClientMetadataError('Client metadata timed out.')));
    req.on('error', (err) =>
      reject(
        err instanceof ClientMetadataError
          ? err
          : new ClientMetadataError('Client metadata could not be fetched.'),
      ),
    );
    req.end();
  });

// ---------------------------------------------------------------------------
// Short-lived cache, so one connection (authorize, consent page, consent POST) fetches once
// ---------------------------------------------------------------------------

/** Used when the document sends no Cache-Control. */
export const DEFAULT_CACHE_SECONDS = 60;
/** Upper bound whatever the document says, so a removed redirect URI stops working soon. */
export const MAX_CACHE_SECONDS = 300;
const MAX_ENTRIES = 500;

/**
 * Wrap a fetcher with an in-memory, per-process cache of successful fetches. Failures are never
 * cached. Best effort on serverless hosts, where each instance has its own cache.
 */
export function cachedFetcher(
  fetchOne: (url: URL) => Promise<FetchedDocument>,
  now: () => number = Date.now,
): ClientMetadataFetcher {
  const cache = new Map<string, { doc: unknown; until: number }>();
  return async (url) => {
    const key = url.href;
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.doc;
    cache.delete(key);

    const { doc, maxAge } = await fetchOne(url);
    const seconds = Math.min(maxAge ?? DEFAULT_CACHE_SECONDS, MAX_CACHE_SECONDS);
    if (seconds > 0) {
      if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
      cache.set(key, { doc, until: now() + seconds * 1000 });
    }
    return doc;
  };
}

/** Production fetcher: SSRF-guarded fetch behind the short cache. */
export const fetchClientMetadataDocument: ClientMetadataFetcher = cachedFetcher(fetchDocument);
