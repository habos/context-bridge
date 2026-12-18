import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { parseScopes, SCOPES } from '@context-bridge/shared';

/** Resolves a bearer token to the user it belongs to. Never trust a user id from tool arguments. */
export interface TokenVerifier {
  verify(token: string): Promise<AuthInfo | null>;
}

export function userIdOf(auth: AuthInfo | undefined): string {
  const userId = auth?.extra?.userId;
  if (typeof userId !== 'string') throw new Error('Unauthenticated tool call');
  return userId;
}

export function grantedScopes(auth: AuthInfo | undefined) {
  return parseScopes(auth?.scopes.join(' '));
}

/** RFC 9728 protected resource metadata for the MCP endpoint. */
export function protectedResourceMetadata(resource: string, issuer: string) {
  return {
    resource,
    authorization_servers: [issuer],
    scopes_supported: [...SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'context-bridge',
  };
}

export function metadataUrlFor(resource: string): string {
  const u = new URL(resource);
  const path = u.pathname === '/' ? '' : u.pathname;
  return `${u.origin}/.well-known/oauth-protected-resource${path}`;
}
