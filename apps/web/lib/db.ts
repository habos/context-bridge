import 'server-only';
import { createDb, type Database } from '@context-bridge/db';
import { env } from './env';

let instance: Database | undefined;

/** One pool per server process, shared by Better Auth and our own routes. */
export function getDb(): Database {
  instance ??= createDb(env().DATABASE_URL).db;
  return instance;
}
