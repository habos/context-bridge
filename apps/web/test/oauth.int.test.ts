/**
 * End to end through the authorization server and the MCP server against a real Postgres:
 * register -> authorize -> consent -> token -> MCP call -> refresh rotation -> reuse detection -> revoke.
 */
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  deleteUnusedDynamicClients,
  postgresRateLimiter,
  schema,
  verifyAccessToken,
  type Database,
} from '@context-bridge/db';
import { memoryMailer } from '@context-bridge/mail';
import { createTestDatabase, type TestDatabase } from '@context-bridge/testing';
import {
  handleAuthorize,
  handleConsentDecision,
  handleRegister,
  handleRevoke,
  handleToken,
  loadConsentRequest,
  oauthConfig,
  type OAuthDeps,
} from '../lib/oauth';
import { OAUTH_LIMITS } from '../lib/oauth/rate-limit';
import { createApp } from '../../mcp/src/app';
import { createDbVerifier } from '../../mcp/src/verifier';

const ISSUER = 'https://app.test';
const RESOURCE = 'https://mcp.test/mcp';
const REDIRECT = 'https://client.example/callback';

let t: TestDatabase;
let db: Database;
let deps: OAuthDeps;
let mcp: ReturnType<typeof createApp>;
let signedIn: string | null = 'u1';
const metadataDocs = new Map<string, unknown>();

beforeAll(async () => {
  t = await createTestDatabase();
  db = t.db;
  deps = {
    db,
    config: oauthConfig(`${ISSUER}/`, RESOURCE),
    getUserId: async () => signedIn,
    fetchClientMetadata: async (u) => {
      if (!metadataDocs.has(u.href)) throw new Error('not found');
      return metadataDocs.get(u.href);
    },
  };
  mcp = createApp({
    resourceUrl: RESOURCE,
    issuerUrl: ISSUER,
    verifier: createDbVerifier(db, RESOURCE),
    tools: { db, mailer: memoryMailer(), rateLimiter: postgresRateLimiter(db), appUrl: ISSUER },
  });
  await db.insert(schema.users).values([
    { id: 'u1', name: 'Sam Rivera', email: 'sam@example.com' },
    { id: 'u2', name: 'Alex Kim', email: 'alex@example.com' },
  ]);
});
afterAll(() => t.drop());

// ---------------------------------------------------------------------------

function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

function form(
  path: string,
  body: Record<string, string | string[]>,
  headers: Record<string, string> = {},
) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) for (const item of [v].flat()) params.append(k, item);
  return new Request(`${ISSUER}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: params,
  });
}

async function register(redirectUris = [REDIRECT]) {
  const res = await handleRegister(
    deps,
    new Request(`${ISSUER}/oauth/register`, {
      method: 'POST',
      body: JSON.stringify({
        client_name: 'Test AI',
        redirect_uris: redirectUris,
        token_endpoint_auth_method: 'client_secret_post',
      }),
    }),
  );
  return { res, body: (await res.json()) as Record<string, unknown> };
}

function authorizeParams(clientId: string, challenge: string, extra: Record<string, string> = {}) {
  return {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: RESOURCE,
    scope: 'share read revoke',
    state: 'xyz',
    ...extra,
  };
}

/** Run authorize + consent and return the code from the redirect. */
async function getCode(
  clientId: string,
  challenge: string,
  granted = ['read'],
  redirectUri = REDIRECT,
) {
  const res = await handleConsentDecision(
    deps,
    form(
      '/oauth/authorize',
      {
        ...authorizeParams(clientId, challenge, { redirect_uri: redirectUri }),
        decision: 'allow',
        granted_scope: granted,
      },
      { origin: ISSUER },
    ),
  );
  expect(res.status).toBe(303);
  const loc = new URL(res.headers.get('location')!);
  expect(loc.searchParams.get('iss')).toBe(ISSUER);
  expect(loc.searchParams.get('state')).toBe('xyz');
  return loc.searchParams.get('code')!;
}

async function exchange(
  clientId: string,
  code: string,
  verifier: string,
  extra: Record<string, string> = {},
) {
  const res = await handleToken(
    deps,
    form('/oauth/token', {
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT,
      resource: RESOURCE,
      ...extra,
    }),
  );
  return { res, body: (await res.json()) as Record<string, string> };
}

async function refresh(clientId: string, refreshToken: string) {
  const res = await handleToken(
    deps,
    form('/oauth/token', {
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: refreshToken,
      resource: RESOURCE,
    }),
  );
  return { res, body: (await res.json()) as Record<string, string> };
}

async function mcpClient(token: string) {
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(RESOURCE), {
      fetch: async (input, init) => mcp.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

async function mcpStatus(token: string) {
  const res = await mcp.request('/mcp', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  return res.status;
}

// ---------------------------------------------------------------------------

describe('OAuth 2.1 authorization server', () => {
  it('registers public clients and rejects unsafe redirect URIs', async () => {
    const ok = await register();
    expect(ok.res.status).toBe(201);
    expect(ok.body).toMatchObject({
      token_endpoint_auth_method: 'none',
      redirect_uris: [REDIRECT],
    });
    expect(String(ok.body.client_id)).toMatch(/^dcr_/);

    for (const bad of [
      ['http://evil.example/cb'],
      ['https://x.example/*'],
      ['javascript:alert(1)'],
      [],
    ]) {
      const res = await register(bad);
      expect(res.res.status).toBe(400);
      expect(res.body.error).toBe('invalid_redirect_uri');
    }
  });

  it('sends signed-out users to sign in, then to consent with the same request', async () => {
    const { body } = await register();
    const { challenge } = pkce();
    const query = new URLSearchParams(authorizeParams(String(body.client_id), challenge));

    signedIn = null;
    const out = await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${query}`));
    signedIn = 'u1';
    expect(out.status).toBe(302);
    const signIn = new URL(out.headers.get('location')!);
    expect(signIn.pathname).toBe('/sign-in');
    const back = new URL(signIn.searchParams.get('callbackURL')!, ISSUER);
    expect(back.pathname).toBe('/oauth/authorize');
    expect(Object.fromEntries(back.searchParams)).toEqual(Object.fromEntries(query));

    const inRes = await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${query}`));
    const consent = new URL(inRes.headers.get('location')!);
    expect(consent.pathname).toBe('/oauth/consent');

    const screen = await loadConsentRequest(deps, consent.searchParams);
    expect(screen).toMatchObject({
      ok: true,
      action: '/oauth/authorize',
      client: { name: 'Test AI', kind: 'dynamic', host: null, verified: false },
      redirect: { kind: 'website', host: 'client.example' },
      requestedScopes: ['share', 'read', 'revoke'],
    });
  });

  it('never redirects to an unregistered redirect URI', async () => {
    const { body } = await register();
    const q = new URLSearchParams(
      authorizeParams(String(body.client_id), pkce().challenge, {
        redirect_uri: 'https://evil.example/cb',
      }),
    );
    const res = await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${q}`));
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();

    const unknown = new URLSearchParams(authorizeParams('dcr_nope', pkce().challenge));
    expect(
      (await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${unknown}`))).status,
    ).toBe(400);
  });

  it.each([
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ resource: 'https://other.test/mcp' }, 'invalid_target'],
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ scope: 'admin' }, 'invalid_scope'],
  ])('redirects errors back to the client: %o', async (override, error) => {
    const { body } = await register();
    const q = new URLSearchParams(
      authorizeParams(String(body.client_id), pkce().challenge, override),
    );
    const res = await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${q}`));
    const loc = new URL(res.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe(REDIRECT);
    expect(loc.searchParams.get('error')).toBe(error);
    expect(loc.searchParams.get('iss')).toBe(ISSUER);
  });

  it('rejects consent posted from another site, without a session, or with nothing ticked', async () => {
    const { body } = await register();
    const p = {
      ...authorizeParams(String(body.client_id), pkce().challenge),
      decision: 'allow',
      granted_scope: 'read',
    };
    expect(
      (
        await handleConsentDecision(
          deps,
          form('/oauth/authorize', p, { origin: 'https://evil.example' }),
        )
      ).status,
    ).toBe(403);
    signedIn = null;
    expect(
      (await handleConsentDecision(deps, form('/oauth/authorize', p, { origin: ISSUER }))).status,
    ).toBe(401);
    signedIn = 'u1';
    expect(
      (
        await handleConsentDecision(
          deps,
          form('/oauth/authorize', { ...p, granted_scope: [] }, { origin: ISSUER }),
        )
      ).status,
    ).toBe(400);

    const denied = await handleConsentDecision(
      deps,
      form('/oauth/authorize', { ...p, decision: 'deny' }, { origin: ISSUER }),
    );
    expect(new URL(denied.headers.get('location')!).searchParams.get('error')).toBe(
      'access_denied',
    );
  });

  it('issues tokens the MCP server accepts, with only the scopes the user ticked', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { verifier, challenge } = pkce();
    const code = await getCode(clientId, challenge, ['read']);

    const { res, body: tokens } = await exchange(clientId, code, verifier);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read' });

    const verified = await verifyAccessToken(db, tokens.access_token!, RESOURCE);
    expect(verified).toMatchObject({ userId: 'u1', clientId, scopes: ['read'] });
    expect(await verifyAccessToken(db, tokens.access_token!, 'https://other.test/mcp')).toBeNull();

    // Only hashes are stored.
    const stored = await db.select({ h: schema.oauthTokens.tokenHash }).from(schema.oauthTokens);
    expect(stored.some((r) => r.h === tokens.access_token || r.h === tokens.refresh_token)).toBe(
      false,
    );

    const client = await mcpClient(tokens.access_token!);
    const read = await client.callTool({ name: 'get_context', arguments: { shareId: 'k7m2x9qa' } });
    expect(JSON.stringify(read.content)).not.toContain('permission');
    const revoke = await client.callTool({
      name: 'revoke_share',
      arguments: { shareId: 'k7m2x9qa' },
    });
    expect(JSON.stringify(revoke.content)).toContain('"revoke\\" permission');
  });

  it('uses each code once and revokes the tokens when a code is replayed', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { verifier, challenge } = pkce();
    const code = await getCode(clientId, challenge);
    const first = await exchange(clientId, code, verifier);
    expect(first.res.status).toBe(200);

    const again = await exchange(clientId, code, verifier);
    expect(again.body.error).toBe('invalid_grant');
    expect(await mcpStatus(first.body.access_token!)).toBe(401);
  });

  it('rejects a wrong verifier, client, redirect URI or resource', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const other = String((await register()).body.client_id);

    const cases: { verifier?: string; client?: string; extra?: Record<string, string> }[] = [
      { verifier: pkce().verifier },
      { client: other },
      { extra: { redirect_uri: 'https://client.example/other' } },
      { extra: { resource: 'https://other.test/mcp' } },
    ];
    for (const bad of cases) {
      const { verifier, challenge } = pkce();
      const code = await getCode(clientId, challenge);
      const r = await exchange(bad.client ?? clientId, code, bad.verifier ?? verifier, bad.extra);
      expect(r.res.status).toBe(400);
      expect(['invalid_grant', 'invalid_target']).toContain(r.body.error);
    }
  });

  it('rejects an expired code', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { verifier, challenge } = pkce();
    const code = await getCode(clientId, challenge);
    await db.update(schema.oauthCodes).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await exchange(clientId, code, verifier)).body.error).toBe('invalid_grant');
  });

  it('rotates refresh tokens and revokes the chain when an old one is reused', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { verifier, challenge } = pkce();
    const t0 = (await exchange(clientId, await getCode(clientId, challenge), verifier)).body;

    const t1 = await refresh(clientId, t0.refresh_token!);
    expect(t1.res.status).toBe(200);
    expect(t1.body.refresh_token).not.toBe(t0.refresh_token);
    expect(await mcpStatus(t1.body.access_token!)).toBe(200);

    // Another client cannot use it.
    const other = String((await register()).body.client_id);
    expect((await refresh(other, t1.body.refresh_token!)).body.error).toBe('invalid_grant');

    // Replaying the rotated token kills everything from this grant.
    expect((await refresh(clientId, t0.refresh_token!)).body.error).toBe('invalid_grant');
    expect(await mcpStatus(t1.body.access_token!)).toBe(401);
    expect((await refresh(clientId, t1.body.refresh_token!)).body.error).toBe('invalid_grant');
  });

  it('revokes tokens through /oauth/revoke and ignores other clients', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { verifier, challenge } = pkce();
    const t = (await exchange(clientId, await getCode(clientId, challenge), verifier)).body;

    const other = String((await register()).body.client_id);
    expect(
      (
        await handleRevoke(
          deps,
          form('/oauth/revoke', { token: t.refresh_token!, client_id: other }),
        )
      ).status,
    ).toBe(200);
    expect(await mcpStatus(t.access_token!)).toBe(200);

    expect(
      (
        await handleRevoke(
          deps,
          form('/oauth/revoke', { token: t.refresh_token!, client_id: clientId }),
        )
      ).status,
    ).toBe(200);
    expect(await mcpStatus(t.access_token!)).toBe(401);
    expect((await refresh(clientId, t.refresh_token!)).body.error).toBe('invalid_grant');
  });

  it('keeps one grant per user and tool, and a revoked grant stops its tokens', async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const a = pkce();
    const t = (await exchange(clientId, await getCode(clientId, a.challenge, ['read']), a.verifier))
      .body;
    const b = pkce();
    await getCode(clientId, b.challenge, ['read', 'share']);

    const grants = await db
      .select()
      .from(schema.oauthGrants)
      .where(eq(schema.oauthGrants.clientId, clientId));
    expect(grants).toHaveLength(1);
    expect(grants[0]!.scopes.sort()).toEqual(['read', 'share']);
    expect((await verifyAccessToken(db, t.access_token!, RESOURCE))?.scopes.sort()).toEqual([
      'read',
      'share',
    ]);

    await db
      .update(schema.oauthGrants)
      .set({ revokedAt: new Date() })
      .where(eq(schema.oauthGrants.id, grants[0]!.id));
    expect(await mcpStatus(t.access_token!)).toBe(401);
    expect((await refresh(clientId, t.refresh_token!)).body.error).toBe('invalid_grant');
  });

  it('supports Client ID Metadata Documents', async () => {
    const clientId = 'https://tool.example/oauth/client.json';
    metadataDocs.set(clientId, {
      client_id: clientId,
      client_name: 'Tool',
      redirect_uris: [REDIRECT],
    });
    const { verifier, challenge } = pkce();

    const screen = await loadConsentRequest(
      deps,
      new URLSearchParams(authorizeParams(clientId, challenge)),
    );
    expect(screen).toMatchObject({
      ok: true,
      // The code goes to client.example, not tool.example, so the name is not verified.
      client: { name: 'Tool', host: 'tool.example', kind: 'metadata_document', verified: false },
      redirect: { kind: 'website', host: 'client.example' },
    });

    const t = await exchange(clientId, await getCode(clientId, challenge), verifier);
    expect(t.res.status).toBe(200);

    // Same host for the document and the redirect: the name is verified.
    const same = 'https://client.example/oauth/client.json';
    metadataDocs.set(same, { client_id: same, client_name: 'Client', redirect_uris: [REDIRECT] });
    const sameScreen = await loadConsentRequest(
      deps,
      new URLSearchParams(authorizeParams(same, challenge)),
    );
    expect(sameScreen).toMatchObject({
      ok: true,
      client: { verified: true, host: 'client.example' },
    });

    // A document whose client_id does not match its URL is refused.
    const fake = 'https://tool.example/oauth/fake.json';
    metadataDocs.set(fake, { client_id: clientId, client_name: 'Tool', redirect_uris: [REDIRECT] });
    const q = new URLSearchParams(authorizeParams(fake, pkce().challenge));
    expect(
      (await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${q}`))).status,
    ).toBe(400);

    // Removing a redirect URI from the document takes effect on the next authorize.
    metadataDocs.set(clientId, {
      client_id: clientId,
      client_name: 'Tool',
      redirect_uris: ['https://tool.example/new'],
    });
    const q2 = new URLSearchParams(authorizeParams(clientId, pkce().challenge));
    expect(
      (await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${q2}`))).status,
    ).toBe(400);
  });

  it('stores a metadata-document client only when a user consents', async () => {
    const clientId = 'https://lazy.example/oauth/client.json';
    metadataDocs.set(clientId, {
      client_id: clientId,
      client_name: 'Lazy',
      redirect_uris: [REDIRECT],
    });
    const rowFor = () =>
      db.select().from(schema.oauthClients).where(eq(schema.oauthClients.id, clientId));
    const { challenge } = pkce();

    const q = new URLSearchParams(authorizeParams(clientId, challenge));
    expect(
      (await handleAuthorize(deps, new Request(`${ISSUER}/oauth/authorize?${q}`))).status,
    ).toBe(302);
    await loadConsentRequest(deps, q);
    expect(await rowFor()).toHaveLength(0);

    await getCode(clientId, challenge);
    expect(await rowFor()).toHaveLength(1);
  });

  it('deletes dynamic clients nobody connected, and keeps the rest', async () => {
    const unused = (await register()).body.client_id as string;
    const used = (await register()).body.client_id as string;
    await getCode(used, pkce().challenge);
    const future = new Date(Date.now() + 60_000);

    expect(await deleteUnusedDynamicClients(db, future)).toBeGreaterThanOrEqual(1);
    const ids = (await db.select({ id: schema.oauthClients.id }).from(schema.oauthClients)).map(
      (r) => r.id,
    );
    expect(ids).not.toContain(unused);
    expect(ids).toContain(used);
    expect(ids).toContain('https://lazy.example/oauth/client.json');
  });

  it('rate-limits the public endpoints per IP', async () => {
    const limited: OAuthDeps = { ...deps, rateLimiter: postgresRateLimiter(db) };
    const reg = (ip: string) =>
      handleRegister(
        limited,
        new Request(`${ISSUER}/oauth/register`, {
          method: 'POST',
          headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` },
          body: JSON.stringify({ client_name: 'Burst', redirect_uris: [REDIRECT] }),
        }),
      );
    for (let i = 0; i < OAUTH_LIMITS.register.limit; i++)
      expect((await reg('203.0.113.7')).status).toBe(201);
    const blocked = await reg('203.0.113.7');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe(String(OAUTH_LIMITS.register.windowSeconds));
    expect(await blocked.json()).toMatchObject({ error: 'slow_down' });
    // Another caller has its own bucket.
    expect((await reg('198.51.100.9')).status).toBe(201);
  });
});
