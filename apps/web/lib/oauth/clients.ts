/**
 * Client registration: Client ID Metadata Documents (preferred by the MCP spec) and RFC 7591
 * Dynamic Client Registration (deprecated in MCP 2026-07-28 but still what most AI tools use).
 * All clients are public clients: no secrets, PKCE S256 required.
 */
import {
  deleteUnusedDynamicClients,
  getOAuthClient,
  insertOAuthClient,
  newOpaqueToken,
  upsertOAuthClient,
} from '@context-bridge/db';
import { log } from '@context-bridge/shared';
import {
  ClientMetadataError,
  isMetadataDocumentClientId,
  parseMetadataDocumentUrl,
  validateClientMetadata,
} from './cimd';
import type { OAuthDeps } from './config';
import { json, oauthError } from './http';
import { enforceRateLimit } from './rate-limit';
import { isAllowedRedirectUri, MAX_REDIRECT_URIS } from './redirect-uri';

export interface ResolvedClient {
  id: string;
  name: string;
  redirectUris: string[];
  /**
   * 'metadata_document': the name comes from a document on the client's own https domain, shown
   * as `host`. 'dynamic': the name is whatever the registering software claimed.
   */
  kind: 'metadata_document' | 'dynamic';
  host: string | null;
}

/** Look up a client by client_id, fetching its metadata document when the id is a URL. */
export async function resolveClient(
  deps: OAuthDeps,
  clientId: string,
): Promise<ResolvedClient | null> {
  if (!clientId || clientId.length > 500) return null;

  if (isMetadataDocumentClientId(clientId)) {
    const url = parseMetadataDocumentUrl(clientId);
    if (!url) return null;
    try {
      // Not stored here: the row is written only when a user consents (persistClient), so
      // unauthenticated authorize requests for made-up URLs leave nothing behind.
      const meta = validateClientMetadata(url, await deps.fetchClientMetadata(url));
      return {
        id: meta.clientId,
        name: meta.name,
        redirectUris: meta.redirectUris,
        kind: 'metadata_document',
        host: url.host,
      };
    } catch (err) {
      log.warn('oauth.client_metadata_rejected', {
        host: url.host,
        reason: err instanceof ClientMetadataError ? err.message : 'fetch_failed',
      });
      return null;
    }
  }

  const row = await getOAuthClient(deps.db, clientId);
  return row ? { ...row, kind: 'dynamic', host: null } : null;
}

/**
 * Make sure the client has a row before a grant references it. Metadata-document clients are
 * stored (or refreshed) at consent time; dynamic clients already have theirs.
 */
export async function persistClient(deps: OAuthDeps, client: ResolvedClient): Promise<void> {
  if (client.kind !== 'metadata_document') return;
  await upsertOAuthClient(deps.db, {
    id: client.id,
    name: client.name,
    redirectUris: client.redirectUris,
  });
}

const UNUSED_CLIENT_SWEEP_CHANCE = 0.02;
const UNUSED_CLIENT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const ALLOWED_GRANT_TYPES = new Set(['authorization_code', 'refresh_token']);

/** POST /oauth/register (RFC 7591). */
export async function handleRegister(deps: OAuthDeps, req: Request): Promise<Response> {
  const limited = await enforceRateLimit(deps, req, 'register');
  if (limited) return limited;
  const text = await req.text();
  if (text.length > 16_384)
    return oauthError('invalid_client_metadata', 'Registration request is too large.');
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return oauthError('invalid_client_metadata', 'Registration request must be a JSON object.');
  }

  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS) {
    return oauthError('invalid_redirect_uri', `Provide 1 to ${MAX_REDIRECT_URIS} redirect_uris.`);
  }
  if (!uris.every(isAllowedRedirectUri)) {
    return oauthError(
      'invalid_redirect_uri',
      'Redirect URIs must be https, http on localhost, or a native app scheme, without fragments or wildcards.',
    );
  }
  const grantTypes = body.grant_types;
  if (
    grantTypes !== undefined &&
    (!Array.isArray(grantTypes) || !grantTypes.every((g) => ALLOWED_GRANT_TYPES.has(g as string)))
  ) {
    return oauthError(
      'invalid_client_metadata',
      'Only authorization_code and refresh_token are supported.',
    );
  }
  const responseTypes = body.response_types;
  if (
    responseTypes !== undefined &&
    (!Array.isArray(responseTypes) || responseTypes.some((r) => r !== 'code'))
  ) {
    return oauthError('invalid_client_metadata', 'Only the "code" response type is supported.');
  }

  const name =
    typeof body.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : 'Unnamed AI tool';
  const id = `dcr_${newOpaqueToken().slice(0, 24)}`;
  await insertOAuthClient(deps.db, { id, name, redirectUris: uris as string[] });
  log.info('oauth.client_registered', { clientId: id });
  // Housekeeping, now and then: drop registrations nobody connected within a week.
  if (Math.random() < UNUSED_CLIENT_SWEEP_CHANCE) {
    const removed = await deleteUnusedDynamicClients(
      deps.db,
      new Date(Date.now() - UNUSED_CLIENT_MAX_AGE_MS),
    );
    if (removed) log.info('oauth.unused_clients_deleted', { count: removed });
  }

  // RFC 7591 lets us replace requested values: every client is public and uses PKCE.
  return json(
    {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    201,
  );
}
