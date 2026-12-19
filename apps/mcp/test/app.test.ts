import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/app';
import type { ToolDeps } from '../src/tools/deps';

const resourceUrl = 'https://mcp.test/mcp';
const app = createApp({
  resourceUrl,
  issuerUrl: 'https://app.test',
  verifier: {
    async verify(token) {
      if (token === 'read-only')
        return { token, clientId: 'c1', scopes: ['read'], extra: { userId: 'u1' } };
      return null;
    },
  },
  // These tests stop at the scope check or at tools not built yet; they never reach the database.
  tools: {} as ToolDeps,
});

async function connect(token: string) {
  const client = new Client({ name: 'test', version: '0' });
  const transport = new StreamableHTTPClientTransport(new URL(resourceUrl), {
    fetch: async (input, init) => app.fetch(new Request(input, init)),
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

describe('MCP app', () => {
  it('serves protected resource metadata', async () => {
    const res = await app.request('/.well-known/oauth-protected-resource/mcp');
    expect(await res.json()).toMatchObject({
      resource: resourceUrl,
      authorization_servers: ['https://app.test'],
      scopes_supported: ['share', 'read', 'revoke'],
    });
  });

  it('rejects requests without a valid token and points to the metadata', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: 'Bearer nope' },
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://mcp.test/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it('lists the five tools with correct annotations', async () => {
    const client = await connect('read-only');
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'find_shared_context',
      'get_context',
      'list_shares',
      'revoke_share',
      'share_context',
    ]);
    expect(tools.find((t) => t.name === 'revoke_share')?.annotations?.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === 'get_context')?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === 'share_context')?.description).toMatch(/explicitly asked/);
  });

  it('links share_context to the review card and serves it as an MCP Apps view', async () => {
    const client = await connect('read-only');
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'share_context')?._meta).toEqual({
      ui: { resourceUri: 'ui://context-bridge/share-review' },
    });
    const { resources } = await client.listResources();
    expect(resources).toContainEqual(
      expect.objectContaining({
        uri: 'ui://context-bridge/share-review',
        mimeType: 'text/html;profile=mcp-app',
      }),
    );
    const { contents } = await client.readResource({ uri: 'ui://context-bridge/share-review' });
    const html = (contents[0] as { text: string }).text;
    expect(contents[0]!.mimeType).toBe('text/html;profile=mcp-app');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    // Self-contained: no external scripts, styles or requests, so the host's default CSP fits.
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=|https?:\/\/(?!www\.w3\.org)/);
    // Data from the tool result is inserted as text only.
    expect(html).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write/);
  });

  it('enforces scopes on every call', async () => {
    const client = await connect('read-only');
    const res = await client.callTool({ name: 'revoke_share', arguments: { shareId: 'k7m2x9qa' } });
    expect(res.isError).toBe(true);
    expect(res.content).toEqual([
      expect.objectContaining({ text: expect.stringContaining('"revoke" permission') }),
    ]);
  });

  it('lets a tool with the right scope through the scope check', async () => {
    const client = await connect('read-only');
    const res = await client.callTool({ name: 'get_context', arguments: { shareId: 'k7m2x9qa' } });
    // Past the scope check the handler runs; with no database here it fails, generically.
    expect(JSON.stringify(res.content)).not.toContain('permission');
    expect(JSON.stringify(res.content)).toContain('problem on our side');
  });
});
