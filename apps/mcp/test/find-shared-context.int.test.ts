import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { postgresRateLimiter, schema, type Database } from '@context-bridge/db';
import { EMBEDDING_DIMENSIONS } from '@context-bridge/db/schema';
import { memoryMailer } from '@context-bridge/mail';
import {
  createGrant,
  createTestDatabase,
  createUser,
  TEST_MCP_RESOURCE,
  type TestDatabase,
} from '@context-bridge/testing';
import { describeShareAccess } from '@context-bridge/testing/vitest';
import { createApp } from '../src/app';
import type { EmbeddingProvider } from '../src/embeddings';
import { createDbVerifier } from '../src/verifier';

/**
 * A fake "semantic" model: words in the same concept group land on the same dimension, so
 * "money" is close to "budget" even though full-text search cannot match them.
 */
const CONCEPTS = [
  ['budget', 'money', 'finance', 'cost', 'pricing'],
  ['launch', 'release', 'ship', 'rollout'],
  ['hiring', 'recruiting', 'candidate', 'interview'],
];
const fakeEmbeddings: EmbeddingProvider & { calls: string[] } = {
  model: 'fake-concepts-1',
  calls: [],
  async embed(texts, kind) {
    this.calls.push(kind);
    return texts.map((t) => {
      const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
      const words = t.toLowerCase().split(/\W+/);
      CONCEPTS.forEach((group, i) => {
        v[i] = words.filter((w) => group.includes(w)).length;
      });
      v[EMBEDDING_DIMENSIONS - 1] = 0.01; // never the zero vector
      return v;
    });
  },
};

function appFor(db: Database, embeddings: EmbeddingProvider | null = fakeEmbeddings) {
  return createApp({
    resourceUrl: TEST_MCP_RESOURCE,
    issuerUrl: 'https://app.test',
    verifier: createDbVerifier(db, TEST_MCP_RESOURCE),
    tools: {
      db,
      mailer: memoryMailer(),
      rateLimiter: postgresRateLimiter(db),
      appUrl: 'https://app.test',
      embeddings,
    },
  });
}

async function callTool(
  db: Database,
  token: string,
  name: string,
  args: Record<string, unknown>,
  embeddings?: EmbeddingProvider | null,
) {
  const app = appFor(db, embeddings);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(TEST_MCP_RESOURCE), {
      fetch: async (input, init) => app.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

type Item = { shareId: string; title: string; direction: string };
const items = (r: CallToolResult) => (r.structuredContent as { items: Item[] }).items;

// Negative access suite: a share must never come back from search unless the viewer may read it.
// The query names the share ID and the factory's title words, so both legs are exercised.
describeShareAccess('find_shared_context', {
  read: async ({ db, user, shareId }) => {
    const res = await callTool(db, user.accessToken, 'find_shared_context', {
      query: `${shareId} test entry`,
      direction: 'both',
      limit: 20,
    });
    return items(res).find((i) => i.shareId === shareId) ?? null;
  },
});

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.drop());

async function share(
  token: string,
  title: string,
  markdown: string,
  recipients: string[],
  embeddings: EmbeddingProvider | null = fakeEmbeddings,
) {
  // Draft first, then confirm with its draftId, as the real flow does.
  const args = { title, markdown, recipients };
  const draft = await callTool(t.db, token, 'share_context', args, embeddings);
  const { draftId } = draft.structuredContent as { draftId: string };
  const res = await callTool(
    t.db,
    token,
    'share_context',
    { ...args, confirmed: true, draftId },
    embeddings,
  );
  return (res.structuredContent as { shareId: string }).shareId;
}

describe('find_shared_context', () => {
  it('embeds on save, records the model, and finds by words and by meaning', async () => {
    const sam = await createUser(t.db, { name: 'Sam Rivera' });
    const alex = await createUser(t.db);
    const samToken = (await createGrant(t.db, sam, { scopes: ['share', 'read'] })).accessToken;
    const alexToken = (await createGrant(t.db, alex, { scopes: ['read'] })).accessToken;

    const budget = await share(samToken, 'Q3 budget review', 'Finance agreed the budget for Q3.', [
      alex.email,
    ]);
    const launch = await share(samToken, 'Launch plan', 'We ship the pricing page first.', [
      alex.email,
    ]);
    const hiring = await share(samToken, 'Hiring notes', 'Two candidate interviews next week.', [
      alex.email,
    ]);

    const [entry] = await t.db
      .select({ model: schema.contextEntries.embeddingModel })
      .from(schema.shares)
      .innerJoin(schema.contextEntries, eq(schema.contextEntries.id, schema.shares.entryId))
      .where(eq(schema.shares.shareId, budget));
    expect(entry!.model).toBe('fake-concepts-1');

    // Full-text.
    const words = await callTool(t.db, alexToken, 'find_shared_context', {
      query: 'budget review',
    });
    expect(items(words)[0]!.shareId).toBe(budget);

    // Meaning only: no document contains "money" or "recruiting".
    const money = await callTool(t.db, alexToken, 'find_shared_context', { query: 'money' });
    expect(items(money)[0]!.shareId).toBe(budget);
    const recruiting = await callTool(t.db, alexToken, 'find_shared_context', {
      query: 'recruiting',
    });
    expect(items(recruiting)[0]!.shareId).toBe(hiring);

    // Results carry share ID, title, sender and date only.
    expect(items(words)[0]).toEqual({
      shareId: budget,
      title: 'Q3 budget review',
      type: 'notes',
      direction: 'received',
      sender: { name: 'Sam Rivera', email: sam.email },
      sharedAt: expect.any(String),
      expiresAt: expect.any(String),
    });
    expect(JSON.stringify(words)).not.toContain('Finance agreed');

    // Exact share ID comes first.
    const byId = await callTool(t.db, alexToken, 'find_shared_context', {
      query: `share ID ${launch}`,
    });
    expect(items(byId)[0]!.shareId).toBe(launch);

    // Direction: Sam's own shares are "sent".
    const sent = await callTool(t.db, samToken, 'find_shared_context', {
      query: 'money',
      direction: 'sent',
    });
    expect(items(sent)[0]).toMatchObject({ shareId: budget, direction: 'sent' });
    const received = await callTool(t.db, samToken, 'find_shared_context', { query: 'money' });
    expect(items(received)).toEqual([]);
  });

  it('drops a share from results the moment it is revoked', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const samToken = (await createGrant(t.db, sam)).accessToken;
    const alexToken = (await createGrant(t.db, alex, { scopes: ['read'] })).accessToken;
    const id = await share(samToken, 'Rollout checklist', 'Steps for the rollout.', [alex.email]);

    expect(
      items(await callTool(t.db, alexToken, 'find_shared_context', { query: 'rollout' })).map(
        (i) => i.shareId,
      ),
    ).toContain(id);
    await callTool(t.db, samToken, 'revoke_share', { shareId: id });
    for (const query of ['rollout', 'release', `share ID ${id}`]) {
      const res = await callTool(t.db, alexToken, 'find_shared_context', { query });
      expect(items(res).map((i) => i.shareId)).not.toContain(id);
    }
  });

  it('works on full-text alone when no provider is set or the provider fails', async () => {
    const sam = await createUser(t.db);
    const alex = await createUser(t.db);
    const samToken = (await createGrant(t.db, sam)).accessToken;
    const alexToken = (await createGrant(t.db, alex, { scopes: ['read'] })).accessToken;
    const failing: EmbeddingProvider = {
      model: 'broken',
      embed: async () => {
        throw new Error('provider down');
      },
    };
    const id = await share(
      samToken,
      'Quarterly offsite agenda',
      'Agenda for the offsite.',
      [alex.email],
      failing,
    );
    expect(id).toBeTruthy();

    const none = await callTool(
      t.db,
      alexToken,
      'find_shared_context',
      { query: 'offsite agenda' },
      null,
    );
    expect(items(none)[0]!.shareId).toBe(id);
    const broken = await callTool(
      t.db,
      alexToken,
      'find_shared_context',
      { query: 'offsite' },
      failing,
    );
    expect(items(broken)[0]!.shareId).toBe(id);
  });

  it('finds a share from a whole question without embeddings, best match first (#55)', async () => {
    const sam = await createUser(t.db);
    const bob = await createUser(t.db);
    const samToken = (await createGrant(t.db, sam)).accessToken;
    const bobToken = (await createGrant(t.db, bob, { scopes: ['read'] })).accessToken;
    const pricing = await share(
      samToken,
      'Q1 pricing decision',
      'We agreed to launch the Team plan at $12 per seat, billed monthly.',
      [bob.email],
      null,
    );
    const onboarding = await share(
      samToken,
      'Customer onboarding checklist',
      'Create the workspace, invite the admin, then book a kickoff call.',
      [bob.email],
      null,
    );
    const lunch = await share(samToken, 'Team lunch', 'Friday at noon.', [bob.email], null);
    const find = async (query: string) =>
      items(await callTool(t.db, bobToken, 'find_shared_context', { query }, null)).map(
        (i) => i.shareId,
      );

    expect((await find('pricing'))[0]).toBe(pricing);
    expect((await find('pricing decision'))[0]).toBe(pricing);
    expect((await find('what did we decide about pricing for the launch'))[0]).toBe(pricing);
    expect((await find('new customer setup steps'))[0]).toBe(onboarding);
    // "team" alone matches lunch too, but the share that has every term comes first.
    const both = await find('team plan pricing');
    expect(both[0]).toBe(pricing);
    expect(both).toContain(lunch);
    // Stop words only, or nothing that stems to a lexeme, finds nothing and does not error.
    expect(await find('what did we')).toEqual([]);
    expect(await find('!!! ???')).toEqual([]);
  });

  it('needs the read scope', async () => {
    const u = await createUser(t.db);
    const token = (await createGrant(t.db, u, { scopes: ['share'] })).accessToken;
    const res = await callTool(t.db, token, 'find_shared_context', { query: 'x' });
    expect(res.isError).toBe(true);
  });
});

describe('voyageProvider', () => {
  it('sends input_type and dimensions and checks the response shape', async () => {
    const { voyageProvider } = await import('../src/embeddings');
    let sent: Record<string, unknown> = {};
    const provider = voyageProvider({
      apiKey: 'k',
      fetch: async (_url, init) => {
        sent = JSON.parse(String(init!.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            data: [{ index: 0, embedding: new Array(EMBEDDING_DIMENSIONS).fill(0.1) }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    const [v] = await provider.embed(['hello'], 'query');
    expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(sent).toMatchObject({ model: 'voyage-4', input_type: 'query', output_dimension: 1024 });

    const bad = voyageProvider({
      apiKey: 'k',
      fetch: async () => new Response('echo: hello', { status: 400 }),
    });
    await expect(bad.embed(['hello'], 'query')).rejects.toThrow(/status 400/);
    await expect(bad.embed(['hello'], 'query')).rejects.not.toThrow(/hello/);
  });
});
