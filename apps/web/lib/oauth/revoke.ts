/** POST /oauth/revoke (RFC 7009). Always 200 for a well-formed request, whatever the token was. */
import { revokeToken } from '@context-bridge/db';
import type { OAuthDeps } from './config';
import { json, oauthError, readForm } from './http';
import { enforceRateLimit } from './rate-limit';

export async function handleRevoke(deps: OAuthDeps, req: Request): Promise<Response> {
  const limited = await enforceRateLimit(deps, req, 'revoke');
  if (limited) return limited;
  const form = await readForm(req);
  if (!form)
    return oauthError('invalid_request', 'Send the request as application/x-www-form-urlencoded.');
  const token = form.get('token');
  const clientId = form.get('client_id');
  if (!token) return oauthError('invalid_request', 'token is required.');
  if (!clientId) return oauthError('invalid_client', 'client_id is required.', 401);
  await revokeToken(deps.db, { token, clientId });
  return json({});
}
