import { describe, expect, it } from 'vitest';
import { canonicalResource, resourceMatches } from './authorize';
import {
  cacheSeconds,
  cachedFetcher,
  isPublicAddress,
  MAX_CACHE_SECONDS,
  parseMetadataDocumentUrl,
  validateClientMetadata,
} from './cimd';
import { clientIp, enforceRateLimit } from './rate-limit';
import { oauthConfig } from './config';
import { authorizationServerMetadata } from './metadata';
import { isValidCodeChallenge, isValidCodeVerifier, s256, verifyPkce } from './pkce';
import { isAllowedRedirectUri, matchesRegisteredRedirectUri } from './redirect-uri';

describe('redirect URIs', () => {
  it.each([
    'https://claude.ai/api/mcp/auth_callback',
    'https://chatgpt.com/connector_platform_oauth_redirect',
    'http://localhost:6274/oauth/callback',
    'http://127.0.0.1:33418/callback',
    'http://[::1]:8080/cb',
    'cursor://anysphere.cursor-mcp/oauth/callback',
    'com.example.app:/oauth2redirect',
  ])('accepts %s', (uri) => expect(isAllowedRedirectUri(uri)).toBe(true));

  it.each([
    'http://example.com/callback',
    'https://example.com/cb#frag',
    'https://*.example.com/cb',
    'https://user:pass@example.com/cb',
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'not a url',
    '',
    42,
  ])('rejects %s', (uri) => expect(isAllowedRedirectUri(uri)).toBe(false));

  it('matches exactly', () => {
    const reg = ['https://claude.ai/api/mcp/auth_callback'];
    expect(matchesRegisteredRedirectUri('https://claude.ai/api/mcp/auth_callback', reg)).toBe(true);
    expect(matchesRegisteredRedirectUri('https://claude.ai/api/mcp/auth_callback/', reg)).toBe(
      false,
    );
    expect(matchesRegisteredRedirectUri('https://claude.ai/api/mcp/auth_callback?x=1', reg)).toBe(
      false,
    );
    expect(matchesRegisteredRedirectUri('https://evil.ai/api/mcp/auth_callback', reg)).toBe(false);
  });

  it('lets only the port vary for loopback IP literals', () => {
    const reg = ['http://127.0.0.1:1000/callback', 'http://localhost:1000/callback'];
    expect(matchesRegisteredRedirectUri('http://127.0.0.1:5555/callback', reg)).toBe(true);
    expect(matchesRegisteredRedirectUri('http://127.0.0.1:5555/other', reg)).toBe(false);
    expect(matchesRegisteredRedirectUri('http://localhost:5555/callback', reg)).toBe(false);
  });
});

describe('PKCE', () => {
  // RFC 7636 appendix B
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  it('matches the RFC 7636 example', () => {
    expect(s256(verifier)).toBe(challenge);
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce(`${verifier}x`, challenge)).toBe(false);
  });

  it('validates formats', () => {
    expect(isValidCodeChallenge(challenge)).toBe(true);
    expect(isValidCodeChallenge('short')).toBe(false);
    expect(isValidCodeVerifier(verifier)).toBe(true);
    expect(isValidCodeVerifier('a'.repeat(42))).toBe(false);
    expect(isValidCodeVerifier('a'.repeat(129))).toBe(false);
  });
});

describe('resource indicators', () => {
  it('compares canonical URIs', () => {
    expect(canonicalResource('HTTPS://MCP.Example.com/mcp/')).toBe('https://mcp.example.com/mcp');
    expect(canonicalResource('https://mcp.example.com/')).toBe('https://mcp.example.com');
    expect(canonicalResource('https://mcp.example.com/mcp#x')).toBeNull();
    expect(resourceMatches('https://MCP.example.com/mcp', 'https://mcp.example.com/mcp')).toBe(
      true,
    );
    expect(resourceMatches('https://mcp.example.com/other', 'https://mcp.example.com/mcp')).toBe(
      false,
    );
    expect(resourceMatches(null, 'https://mcp.example.com/mcp')).toBe(false);
  });
});

describe('client ID metadata documents', () => {
  it('accepts only https URLs with a path, on a DNS name', () => {
    expect(parseMetadataDocumentUrl('https://app.example.com/client.json')).not.toBeNull();
    expect(parseMetadataDocumentUrl('https://app.example.com/')).toBeNull();
    expect(parseMetadataDocumentUrl('https://app.example.com:8443/client.json')).toBeNull();
    expect(parseMetadataDocumentUrl('https://127.0.0.1/client.json')).toBeNull();
    expect(parseMetadataDocumentUrl('https://[::1]/client.json')).toBeNull();
    expect(parseMetadataDocumentUrl('https://app.example.com/a/../client.json')).toBeNull();
    expect(parseMetadataDocumentUrl('https://u:p@app.example.com/client.json')).toBeNull();
  });

  it('validates the document against its URL', () => {
    const url = new URL('https://app.example.com/client.json');
    const good = {
      client_id: url.href,
      client_name: 'Example',
      redirect_uris: ['https://app.example.com/cb'],
    };
    expect(validateClientMetadata(url, good)).toEqual({
      clientId: url.href,
      name: 'Example',
      redirectUris: ['https://app.example.com/cb'],
    });
    expect(() =>
      validateClientMetadata(url, { ...good, client_id: 'https://other.example/c.json' }),
    ).toThrow();
    expect(() =>
      validateClientMetadata(url, { ...good, redirect_uris: ['javascript:x'] }),
    ).toThrow();
    expect(() => validateClientMetadata(url, { ...good, client_name: '' })).toThrow();
    expect(() =>
      validateClientMetadata(url, { ...good, token_endpoint_auth_method: 'private_key_jwt' }),
    ).toThrow();
    expect(() => validateClientMetadata(url, [])).toThrow();
  });

  it('blocks private, loopback and metadata-service addresses', () => {
    for (const ip of [
      '10.1.2.3',
      '127.0.0.1',
      '169.254.169.254',
      '192.168.1.1',
      '172.20.0.1',
      '100.64.0.1',
      '0.0.0.0',
    ]) {
      expect(isPublicAddress(ip, 4)).toBe(false);
    }
    for (const ip of [
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::127.0.0.1',
      '2002:7f00:1::',
      '2001:0:4136::1',
    ]) {
      expect(isPublicAddress(ip, 6)).toBe(false);
    }
    expect(isPublicAddress('8.8.8.8', 4)).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111', 6)).toBe(true);
  });
});

describe('authorization server metadata', () => {
  it('advertises what MCP clients need', () => {
    const m = authorizationServerMetadata(oauthConfig('https://app.test/', 'https://mcp.test/mcp'));
    expect(m).toMatchObject({
      issuer: 'https://app.test',
      authorization_endpoint: 'https://app.test/oauth/authorize',
      token_endpoint: 'https://app.test/oauth/token',
      registration_endpoint: 'https://app.test/oauth/register',
      revocation_endpoint: 'https://app.test/oauth/revoke',
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
      scopes_supported: ['share', 'read', 'revoke'],
    });
  });
});

describe('metadata document cache', () => {
  it('reads max-age and refuses to cache no-store', () => {
    expect(cacheSeconds(undefined)).toBeNull();
    expect(cacheSeconds('public, max-age=120')).toBe(120);
    expect(cacheSeconds('no-store')).toBe(0);
    expect(cacheSeconds('max-age=60, private')).toBe(0);
  });

  it('fetches once within the lifetime, caps it, and never caches failures', async () => {
    let clock = 0;
    let calls = 0;
    let fail = false;
    const fetcher = cachedFetcher(
      async () => {
        calls++;
        if (fail) throw new Error('down');
        return { doc: { n: calls }, maxAge: 86_400 };
      },
      () => clock,
    );
    const url = new URL('https://tool.example/client.json');
    expect(await fetcher(url)).toEqual({ n: 1 });
    expect(await fetcher(url)).toEqual({ n: 1 });
    clock += MAX_CACHE_SECONDS * 1000 + 1;
    expect(await fetcher(url)).toEqual({ n: 2 });

    const other = new URL('https://other.example/client.json');
    fail = true;
    await expect(fetcher(other)).rejects.toThrow();
    fail = false;
    expect(await fetcher(other)).toEqual({ n: 4 });
  });

  it('does not cache when the document says no-store', async () => {
    let calls = 0;
    const fetcher = cachedFetcher(async () => ({ doc: ++calls, maxAge: 0 }));
    const url = new URL('https://tool.example/client.json');
    await fetcher(url);
    await fetcher(url);
    expect(calls).toBe(2);
  });
});

describe('OAuth rate limits', () => {
  const req = (headers: Record<string, string>) =>
    new Request('https://app.test/oauth/token', { headers });

  it('takes the first entry of the configured header', () => {
    expect(clientIp(req({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), 'x-forwarded-for')).toBe(
      '203.0.113.7',
    );
    expect(clientIp(req({ 'fly-client-ip': '2001:DB8::1' }), 'fly-client-ip')).toBe('2001:db8::1');
    expect(clientIp(req({}), 'x-forwarded-for')).toBe('unknown');
  });

  it('answers 429 with Retry-After, and an error page on authorize', async () => {
    const deps = {
      config: oauthConfig('https://app.test', 'https://mcp.test/mcp'),
      rateLimiter: { consume: async () => false },
    } as unknown as Parameters<typeof enforceRateLimit>[0];
    const token = await enforceRateLimit(deps, req({}), 'token');
    expect(token?.status).toBe(429);
    expect(token?.headers.get('retry-after')).toBe('60');
    const page = await enforceRateLimit(deps, req({}), 'authorize');
    expect(page?.status).toBe(429);
    expect(page?.headers.get('content-type')).toContain('text/plain');
  });

  it('lets calls through when under the limit or with no limiter', async () => {
    const config = oauthConfig('https://app.test', 'https://mcp.test/mcp');
    const ok = { config, rateLimiter: { consume: async () => true } } as unknown as Parameters<
      typeof enforceRateLimit
    >[0];
    expect(await enforceRateLimit(ok, req({}), 'register')).toBeNull();
    const none = { config } as unknown as Parameters<typeof enforceRateLimit>[0];
    expect(await enforceRateLimit(none, req({}), 'register')).toBeNull();
  });
});
