/**
 * OAuth 2.1 authorization server for MCP clients. Framework-free (Request -> Response) so it is
 * tested without Next.js; `lib/oauth-server.ts` wires it to env, the database and Better Auth.
 */
export * from './config';
export { authorizationServerMetadata } from './metadata';
export { handleRegister, resolveClient, type ResolvedClient } from './clients';
export {
  handleAuthorize,
  handleConsentDecision,
  loadConsentRequest,
  parseAuthorizeRequest,
} from './authorize';
export { handleToken } from './token';
export { handleRevoke } from './revoke';
export { fetchClientMetadataDocument, type ClientMetadataFetcher } from './cimd';
export { preflight, json } from './http';
