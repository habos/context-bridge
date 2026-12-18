import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createDb, type Database } from '@context-bridge/db';
import { runMigrations } from '@context-bridge/db/migrate';

/**
 * Fresh databases for integration tests.
 *
 * The global setup migrates one template database per run from scratch. Each test file then gets
 * its own copy (`CREATE DATABASE ... TEMPLATE`), which takes milliseconds, so files never see each
 * other's rows and can run in parallel. Works on any Postgres 15+ with pgvector whose user may
 * create databases (the docker-compose and CI users can).
 */

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      'Integration tests need DATABASE_URL. Run `docker compose up -d db` (see .env.example).',
    );
  return url;
}

function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

function baseName(url: string): string {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error(`Unexpected database name in DATABASE_URL.`);
  return name;
}

export function templateName(url = databaseUrl()): string {
  return `${baseName(url)}_tmpl`;
}

function testDbPrefix(url: string): string {
  return `${baseName(url)}_t_`;
}

async function admin<T>(url: string, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Drop and re-create the template database, then run every migration into it. */
export async function prepareTemplate(url = databaseUrl()): Promise<void> {
  const tmpl = templateName(url);
  await admin(url, async (c) => {
    await c.query(`drop database if exists "${tmpl}" with (force)`);
    await c.query(`create database "${tmpl}"`);
  });
  await runMigrations(withDatabase(url, tmpl));
}

/** Drop every per-file database a run left behind (also ones from crashed runs). */
export async function dropTestDatabases(url = databaseUrl()): Promise<void> {
  await admin(url, async (c) => {
    const { rows } = await c.query<{ datname: string }>(
      `select datname from pg_database where starts_with(datname, $1) or datname = $2`,
      [testDbPrefix(url), templateName(url)],
    );
    for (const { datname } of rows)
      await c.query(`drop database if exists "${datname}" with (force)`);
  });
}

export interface TestDatabase {
  db: Database;
  pool: pg.Pool;
  /** Connection string of this copy, e.g. for a server under test. */
  url: string;
  name: string;
  /** Close the pool and drop the copy. Call it in afterAll. */
  drop(): Promise<void>;
}

/** A freshly migrated database of its own. Needs the integration global setup to have run. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const url = databaseUrl();
  const name = `${testDbPrefix(url)}${randomBytes(6).toString('hex')}`;
  await admin(url, (c) => c.query(`create database "${name}" template "${templateName(url)}"`));
  const testUrl = withDatabase(url, name);
  const { db, pool } = createDb(testUrl, { max: 4 });
  return {
    db,
    pool,
    url: testUrl,
    name,
    async drop() {
      await pool.end();
      await admin(url, (c) => c.query(`drop database if exists "${name}" with (force)`));
    },
  };
}
