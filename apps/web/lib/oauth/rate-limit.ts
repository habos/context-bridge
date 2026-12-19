/**
 * Per-IP limits on the public OAuth endpoints. Anyone on the internet can call them without an
 * account, so they are the cheapest way to fill tables (client registration), make this server
 * fetch URLs (metadata documents) or grind at codes and tokens.
 *
 * The limiter is the Postgres-backed one from packages/db (portable, no KV). Limits are generous
 * for real AI tools, which make a handful of calls per connection.
 */
import { log } from '@context-bridge/shared';
import type { OAuthDeps } from './config';
import { errorPage, json } from './http';

export type OAuthEndpoint = 'authorize' | 'register' | 'token' | 'revoke';

export const OAUTH_LIMITS: Record<OAuthEndpoint, { limit: number; windowSeconds: number }> = {
  /** GET and POST /oauth/authorize, plus the consent page. Each may fetch a metadata document. */
  authorize: { limit: 60, windowSeconds: 60 },
  /** Dynamic client registration writes a row each time. */
  register: { limit: 20, windowSeconds: 3600 },
  token: { limit: 60, windowSeconds: 60 },
  revoke: { limit: 60, windowSeconds: 60 },
};

/**
 * The caller's IP, from the header the host's proxy sets (OAuthConfig.clientIpHeader). Only the
 * first entry is used: Vercel, Fly, Cloudflare and most load balancers overwrite or prepend it, so
 * a client cannot choose it. Without the header every caller shares one bucket.
 */
export function clientIp(req: Request, header: string): string {
  const raw = req.headers.get(header);
  const first = raw?.split(',')[0]?.trim();
  return first && first.length <= 64 ? first.toLowerCase() : 'unknown';
}

let warnedMissingIpHeader = false;

/**
 * Without the header every caller shares one bucket, so one noisy client could lock everyone out
 * of sign-in. Say so once per process in production, where it means CLIENT_IP_HEADER is wrong.
 */
function warnMissingIpHeaderOnce(header: string) {
  if (warnedMissingIpHeader || process.env.NODE_ENV !== 'production') return;
  warnedMissingIpHeader = true;
  log.warn('oauth.client_ip_header_missing', { header });
}

/** Null when the call may go ahead, otherwise the 429 response to send. */
export async function enforceRateLimit(
  deps: OAuthDeps,
  req: Request,
  endpoint: OAuthEndpoint,
): Promise<Response | null> {
  if (!deps.rateLimiter) return null;
  const { limit, windowSeconds } = OAUTH_LIMITS[endpoint];
  const ip = clientIp(req, deps.config.clientIpHeader);
  if (ip === 'unknown') warnMissingIpHeaderOnce(deps.config.clientIpHeader);
  const ok = await deps.rateLimiter.consume(`oauth:${endpoint}:${ip}`, { limit, windowSeconds });
  if (ok) return null;

  log.warn('oauth.rate_limited', { endpoint });
  const retryAfter = String(windowSeconds);
  if (endpoint === 'authorize') {
    const res = errorPage(
      'Too many sign-in attempts from your network. Wait a minute and try again.',
      429,
    );
    res.headers.set('Retry-After', retryAfter);
    return res;
  }
  return json(
    { error: 'slow_down', error_description: 'Too many requests. Try again later.' },
    429,
    { 'Retry-After': retryAfter },
  );
}
