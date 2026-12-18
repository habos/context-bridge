import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDb } from '../src/client';
import { runMigrations } from '../src/migrate';
import { contextEntries, shares, users } from '../schema';

const url = process.env.DATABASE_URL;
if (!url)
  throw new Error('Integration tests need DATABASE_URL (see .env.example and docker-compose.yml)');

const { db, pool } = createDb(url, { max: 2 });

beforeAll(async () => {
  await pool.query(
    'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;',
  );
  await runMigrations(url);
});
afterAll(() => pool.end());

describe('schema', () => {
  it('has pgvector and full-text search working', async () => {
    const [user] = await db
      .insert(users)
      .values({ id: 'u1', name: 'Sam Rivera', email: 'sam@example.com' })
      .returning();
    const [entry] = await db
      .insert(contextEntries)
      .values({
        authorId: user!.id,
        type: 'meeting_recap',
        title: 'Q3 launch recap',
        markdown: 'We agreed to ship the pricing page first.',
        embedding: Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0)),
        embeddingModel: 'test',
      })
      .returning();
    const hits = await db
      .select({ id: contextEntries.id })
      .from(contextEntries)
      .where(sql`${contextEntries.search} @@ websearch_to_tsquery('english', 'pricing launch')`);
    expect(hits.map((h) => h.id)).toEqual([entry!.id]);
  });

  it('rejects shares that last longer than one year', async () => {
    const [entry] = await db.select().from(contextEntries).limit(1);
    const created = new Date('2026-12-18T00:00:00Z');
    await expect(
      db.insert(shares).values({
        shareId: 'abcd2345',
        entryId: entry!.id,
        senderId: 'u1',
        createdAt: created,
        expiresAt: new Date('2027-12-19T00:00:00Z'),
      }),
    ).rejects.toThrow();
  });
});
