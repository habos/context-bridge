/** POST /oauth/token: authorization_code (with PKCE) and refresh_token grants. Public clients only. */
import {
  consumeAuthorizationCode,
  issueTokens,
  rotateRefreshToken,
  type IssuedTokens,
} from '@context-bridge/db';
import { log } from '@context-bridge/shared';
import { resourceMatches } from './authorize';
import type { OAuthDeps } from './config';
import { json, oauthError, readForm } from './http';
import { isValidCodeVerifier, verifyPkce } from './pkce';
import { enforceRateLimit } from './rate-limit';

function tokenResponse(t: IssuedTokens): Response {
  return json({
    access_token: t.accessToken,
    token_type: 'Bearer',
    expires_in: t.expiresIn,
    refresh_token: t.refreshToken,
    scope: t.scopes.join(' '),
  });
}

/** client_id from the form, or from HTTP Basic for clients that send it there with an empty secret. */
function clientIdOf(req: Request, form: URLSearchParams): string | null {
  const fromForm = form.get('client_id');
  if (fromForm) return fromForm;
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
      const id = decodeURIComponent(decoded.split(':')[0] ?? '');
      return id || null;
    } catch {
      return null;
    }
  }
  return null;
}

export async function handleToken(deps: OAuthDeps, req: Request): Promise<Response> {
  const limited = await enforceRateLimit(deps, req, 'token');
  if (limited) return limited;
  const form = await readForm(req);
  if (!form)
    return oauthError(
      'invalid_request',
      'Send the token request as application/x-www-form-urlencoded.',
    );
  const clientId = clientIdOf(req, form);
  if (!clientId) return oauthError('invalid_client', 'client_id is required.', 401);

  const resource = form.get('resource');
  if (resource !== null && !resourceMatches(resource, deps.config.resource)) {
    return oauthError(
      'invalid_target',
      'The resource parameter must be the context-bridge MCP server URL.',
    );
  }
  const lifetimes = deps.config;

  switch (form.get('grant_type')) {
    case 'authorization_code': {
      const code = form.get('code');
      const verifier = form.get('code_verifier');
      const redirectUri = form.get('redirect_uri');
      if (!code) return oauthError('invalid_request', 'code is required.');
      if (!isValidCodeVerifier(verifier))
        return oauthError('invalid_request', 'A valid code_verifier is required.');

      const now = new Date();
      const row = await consumeAuthorizationCode(deps.db, code, now);
      if (row === 'reused') {
        log.warn('oauth.code_reused', {});
        return oauthError('invalid_grant', 'This authorization code was already used.');
      }
      if (!row) return oauthError('invalid_grant', 'The authorization code is not valid.');
      const valid =
        row.clientId === clientId &&
        !row.grantRevoked &&
        row.expiresAt.getTime() > now.getTime() &&
        // OAuth 2.1: redirect_uri is required here when it was sent to the authorize endpoint (always, for us).
        redirectUri === row.redirectUri &&
        verifyPkce(verifier, row.codeChallenge);
      if (!valid) {
        // The code is spent either way; the client must start a new authorization.
        return oauthError('invalid_grant', 'The authorization code is not valid.');
      }
      const tokens = await issueTokens(deps.db, row.grantId, row.resource, lifetimes, now);
      log.info('oauth.tokens_issued', { grantId: row.grantId });
      return tokenResponse(tokens);
    }

    case 'refresh_token': {
      const refreshToken = form.get('refresh_token');
      if (!refreshToken) return oauthError('invalid_request', 'refresh_token is required.');
      const result = await rotateRefreshToken(
        deps.db,
        { refreshToken, clientId, ...(resource ? { resource: deps.config.resource } : {}) },
        lifetimes,
      );
      if (!result.ok) {
        if (result.reason === 'reused') log.warn('oauth.refresh_reused', {});
        return oauthError('invalid_grant', 'The refresh token is not valid.');
      }
      return tokenResponse(result.tokens);
    }

    default:
      return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
}
