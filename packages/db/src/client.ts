import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../schema';

export type Database = NodePgDatabase<typeof schema>;

/** Create a Drizzle client on a plain node-postgres pool. Works with any Postgres 15+ with pgvector. */
export function createDb(connectionString: string, opts: { max?: number } = {}) {
  const pool = new pg.Pool({ connectionString, max: opts.max ?? 10 });
  return { db: drizzle(pool, { schema }), pool };
}
