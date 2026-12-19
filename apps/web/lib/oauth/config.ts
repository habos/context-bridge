import type { Database, RateLimiter } from '@context-bridge/db';
import type { ClientMetadataFetcher } from './cimd';

export interface OAuthConfig {
  /** Issuer identifier: the web app's public URL without a trailing slash (APP_URL). */
  issuer: string;
  /** The MCP server's canonical URI (MCP_RESOURCE_URL). Tokens are only issued for it. */
  resource: string;
  accessTokenSeconds: number;
  refreshTokenSeconds: number;
  codeSeconds: number;
  /** Request header that carries the caller's IP, set by the host's proxy (CLIENT_IP_HEADER). */
  clientIpHeader: string;
}

export const DEFAULT_LIFETIMES = {
  /** Short-lived access tokens; scopes and revocation are re-read from the grant on every call anyway. */
  accessTokenSeconds: 60 * 60,
  /** Refresh tokens rotate on every use; an idle connection lapses after 30 days. */
  refreshTokenSeconds: 30 * 24 * 60 * 60,
  /** Authorization codes are single use and expire fast. */
  codeSeconds: 5 * 60,
} as const;

export function oauthConfig(
  appUrl: string,
  resourceUrl: string,
  clientIpHeader = 'x-forwarded-for',
): OAuthConfig {
  return {
    issuer: appUrl.replace(/\/+$/, ''),
    resource: resourceUrl,
    clientIpHeader: clientIpHeader.toLowerCase(),
    ...DEFAULT_LIFETIMES,
  };
}

export interface OAuthDeps {
  db: Database;
  config: OAuthConfig;
  /** The signed-in web user (Better Auth session cookie), or null. */
  getUserId(req: Request): Promise<string | null>;
  /** Fetches Client ID Metadata Documents. Injected so tests never touch the network. */
  fetchClientMetadata: ClientMetadataFetcher;
  /** Per-IP limits on the public endpoints. Always set in production (lib/oauth-server.ts). */
  rateLimiter?: RateLimiter;
}

/** Where signed-out users go first. Built by the frontend (Figma 1.1); it returns to `callbackURL`. */
export const SIGN_IN_PATH = '/sign-in';
/** The consent screen (Figma 1.4). It posts the decision back to the authorize endpoint. */
export const CONSENT_PATH = '/oauth/consent';
export const AUTHORIZE_PATH = '/oauth/authorize';
export const TOKEN_PATH = '/oauth/token';
export const REGISTER_PATH = '/oauth/register';
export const REVOKE_PATH = '/oauth/revoke';
