/**
 * The authorization endpoint (OAuth 2.1 section 4.1, MCP authorization spec).
 *
 * GET  /oauth/authorize  validates the request, sends signed-out users to sign in with Google,
 *                        then forwards to the consent screen with the same query string.
 * POST /oauth/authorize  receives the consent screen's form: decision=allow|deny and one
 *                        `scope` field per ticked permission, plus the original parameters.
 *                        It re-validates everything, records the grant and redirects to the client.
 */
import { createAuthorizationCode, upsertGrant } from '@context-bridge/db';
import { log, parseScopes, SCOPES, type Scope } from '@context-bridge/shared';
import { persistClient, resolveClient, type ResolvedClient } from './clients';
import { AUTHORIZE_PATH, CONSENT_PATH, SIGN_IN_PATH, type OAuthDeps } from './config';
import { errorPage, redirect } from './http';
import { isValidCodeChallenge } from './pkce';
import { enforceRateLimit } from './rate-limit';
import { matchesRegisteredRedirectUri } from './redirect-uri';

/** The parameters we carry from the client, through sign-in and consent, unchanged. */
export const AUTHORIZE_PARAMS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'scope',
  'state',
  'code_challenge',
  'code_challenge_method',
  'resource',
] as const;

export interface AuthorizeRequest {
  client: ResolvedClient;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  /** Scopes the client asked for (all scopes when it sent none). The user may grant fewer. */
  requestedScopes: Scope[];
  resource: string;
  /** The original parameters, to put in the consent form as hidden fields. */
  params: Record<string, string>;
}

export type AuthorizeParseResult =
  | { ok: true; request: AuthorizeRequest }
  /** Cannot be sent to the client: unknown client or redirect URI. Show an error page. */
  | { ok: false; redirectable: false; message: string }
  /** Sent back to the client's redirect URI as error=... */
  | {
      ok: false;
      redirectable: true;
      redirectUri: string;
      state: string | null;
      error: string;
      description: string;
    };

/** Lower-case scheme and host and drop a lone trailing slash, for RFC 8707 resource comparison. */
export function canonicalResource(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.hash) return null;
    // URL() already lower-cases scheme and host and drops default ports.
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return `${u.protocol}//${u.host}${path}${u.search}`;
  } catch {
    return null;
  }
}

export function resourceMatches(requested: string | null, configured: string): boolean {
  if (!requested) return false;
  const a = canonicalResource(requested);
  return a !== null && a === canonicalResource(configured);
}

export async function parseAuthorizeRequest(
  deps: OAuthDeps,
  input: URLSearchParams,
): Promise<AuthorizeParseResult> {
  const get = (k: string) => {
    const all = input.getAll(k);
    // Duplicate parameters are an error (OAuth 2.1 section 3.1); treat as missing.
    return all.length === 1 ? all[0]! : null;
  };
  for (const k of AUTHORIZE_PARAMS) {
    if (input.getAll(k).length > 1) {
      return {
        ok: false,
        redirectable: false,
        message: `The authorization request repeats "${k}".`,
      };
    }
  }

  const clientId = get('client_id');
  const client = clientId ? await resolveClient(deps, clientId) : null;
  if (!client) {
    return {
      ok: false,
      redirectable: false,
      message: 'This AI tool is not registered with context-bridge.',
    };
  }

  let redirectUri = get('redirect_uri');
  if (!redirectUri && client.redirectUris.length === 1) redirectUri = client.redirectUris[0]!;
  if (!redirectUri || !matchesRegisteredRedirectUri(redirectUri, client.redirectUris)) {
    return {
      ok: false,
      redirectable: false,
      message: 'The redirect address does not match what this AI tool registered.',
    };
  }

  const state = get('state');
  const fail = (error: string, description: string): AuthorizeParseResult => ({
    ok: false,
    redirectable: true,
    redirectUri: redirectUri!,
    state,
    error,
    description,
  });

  if (get('response_type') !== 'code') {
    return fail('unsupported_response_type', 'Only response_type=code is supported.');
  }
  const codeChallenge = get('code_challenge');
  if (get('code_challenge_method') !== 'S256' || !isValidCodeChallenge(codeChallenge)) {
    return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required.');
  }
  if (!resourceMatches(get('resource'), deps.config.resource)) {
    return fail(
      'invalid_target',
      'The resource parameter must be the context-bridge MCP server URL.',
    );
  }

  const rawScope = get('scope');
  // Unknown scopes (e.g. offline_access) are ignored; refresh tokens are always issued.
  const requestedScopes = rawScope && rawScope.trim() ? parseScopes(rawScope) : [...SCOPES];
  if (requestedScopes.length === 0) {
    return fail('invalid_scope', `Request one or more of: ${SCOPES.join(', ')}.`);
  }

  const params: Record<string, string> = {};
  for (const k of AUTHORIZE_PARAMS) {
    const v = k === 'redirect_uri' ? redirectUri : get(k);
    if (v !== null) params[k] = v;
  }

  return {
    ok: true,
    request: {
      client,
      redirectUri,
      state,
      codeChallenge: codeChallenge!,
      requestedScopes,
      resource: deps.config.resource,
      params,
    },
  };
}

/** Build the redirect back to the client, always with `iss` (RFC 9207). */
export function clientRedirect(
  deps: OAuthDeps,
  redirectUri: string,
  values: Record<string, string | null>,
  status: 302 | 303 = 302,
): Response {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(values)) if (v !== null) url.searchParams.set(k, v);
  url.searchParams.set('iss', deps.config.issuer);
  return redirect(url.toString(), status);
}

function relayError(
  deps: OAuthDeps,
  r: Extract<AuthorizeParseResult, { redirectable: true }>,
  status: 302 | 303,
) {
  return clientRedirect(
    deps,
    r.redirectUri,
    { error: r.error, error_description: r.description, state: r.state },
    status,
  );
}

/** GET /oauth/authorize */
export async function handleAuthorize(deps: OAuthDeps, req: Request): Promise<Response> {
  const limited = await enforceRateLimit(deps, req, 'authorize');
  if (limited) return limited;
  const url = new URL(req.url);
  const parsed = await parseAuthorizeRequest(deps, url.searchParams);
  if (!parsed.ok) {
    return parsed.redirectable ? relayError(deps, parsed, 302) : errorPage(parsed.message);
  }

  const query = new URLSearchParams(parsed.request.params).toString();
  const userId = await deps.getUserId(req);
  if (!userId) {
    const back = `${AUTHORIZE_PATH}?${query}`;
    return redirect(`${deps.config.issuer}${SIGN_IN_PATH}?callbackURL=${encodeURIComponent(back)}`);
  }
  return redirect(`${deps.config.issuer}${CONSENT_PATH}?${query}`);
}

/**
 * The consent form must come from our own consent page. Session cookies are SameSite=Lax, so a
 * cross-site POST carries no session anyway; this check is a second lock.
 */
function isSameOrigin(deps: OAuthDeps, req: Request): boolean {
  const origin = req.headers.get('origin');
  if (origin) return origin === new URL(deps.config.issuer).origin;
  return req.headers.get('sec-fetch-site') === 'same-origin';
}

/** POST /oauth/authorize, from the consent screen (Figma 1.4). */
export async function handleConsentDecision(deps: OAuthDeps, req: Request): Promise<Response> {
  const limited = await enforceRateLimit(deps, req, 'authorize');
  if (limited) return limited;
  if (!isSameOrigin(deps, req))
    return errorPage('This form must be sent from context-bridge.', 403);
  const userId = await deps.getUserId(req);
  if (!userId) return errorPage('Sign in to context-bridge first.', 401);

  const type = req.headers.get('content-type') ?? '';
  if (
    !type.startsWith('application/x-www-form-urlencoded') &&
    !type.startsWith('multipart/form-data')
  ) {
    return errorPage('Unsupported form encoding.', 415);
  }
  const form = await req.formData();
  const params = new URLSearchParams();
  for (const k of AUTHORIZE_PARAMS) {
    for (const v of form.getAll(k)) if (typeof v === 'string') params.append(k, v);
  }
  const parsed = await parseAuthorizeRequest(deps, params);
  if (!parsed.ok) {
    return parsed.redirectable ? relayError(deps, parsed, 303) : errorPage(parsed.message);
  }
  const r = parsed.request;

  if (form.get('decision') !== 'allow') {
    return clientRedirect(
      deps,
      r.redirectUri,
      {
        error: 'access_denied',
        error_description: 'The user did not allow access.',
        state: r.state,
      },
      303,
    );
  }

  const ticked = form.getAll('granted_scope').filter((v): v is string => typeof v === 'string');
  const granted = parseScopes(ticked.join(' ')).filter((s) => r.requestedScopes.includes(s));
  if (granted.length === 0) {
    // The consent screen blocks Allow with nothing ticked (Figma 1.4a); this is the server-side lock.
    return errorPage('Pick at least one permission.', 400);
  }

  await persistClient(deps, r.client);
  const { grantId } = await upsertGrant(deps.db, {
    userId,
    clientId: r.client.id,
    scopes: granted,
  });
  const code = await createAuthorizationCode(deps.db, {
    grantId,
    codeChallenge: r.codeChallenge,
    redirectUri: r.redirectUri,
    resource: r.resource,
    ttlSeconds: deps.config.codeSeconds,
  });
  log.info('oauth.code_issued', { grantId });
  return clientRedirect(deps, r.redirectUri, { code, state: r.state }, 303);
}

/**
 * For the consent page (server component): validate the request in the page's query string and
 * return what the screen shows. The page renders a form that POSTs `hiddenFields` plus
 * `decision` and one `granted_scope` per ticked box to /oauth/authorize.
 */
export async function loadConsentRequest(deps: OAuthDeps, query: URLSearchParams) {
  const parsed = await parseAuthorizeRequest(deps, query);
  if (!parsed.ok) {
    return {
      ok: false as const,
      message: parsed.redirectable ? parsed.description : parsed.message,
    };
  }
  const r = parsed.request;
  const redirect = describeRedirect(r.redirectUri);
  return {
    ok: true as const,
    action: AUTHORIZE_PATH,
    client: {
      name: r.client.name,
      host: r.client.host,
      kind: r.client.kind,
      /**
       * True only when the name comes from a metadata document on the same host the code is sent
       * to. Otherwise the screen must label the name as unverified (a DCR client can call itself
       * anything) and lead with `redirect`.
       */
      verified: r.client.kind === 'metadata_document' && redirect.host === r.client.host,
    },
    /** Where the authorization code goes. Always shown on the consent screen. */
    redirect,
    requestedScopes: r.requestedScopes,
    hiddenFields: r.params,
  };
}

/**
 * Describe where an authorization code would be sent, for the consent screen. Loopback and
 * private-use schemes reach an app on the user's own device; anything else is a website host.
 */
export function describeRedirect(redirectUri: string): {
  kind: 'website' | 'this_device';
  host: string | null;
} {
  const u = new URL(redirectUri);
  if (u.protocol === 'https:') return { kind: 'website', host: u.host };
  return { kind: 'this_device', host: null };
}
