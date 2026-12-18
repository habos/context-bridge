import pg from 'pg';
import { runMigrations } from '@context-bridge/db/migrate';
import { E2E_ENV } from './env';

/** Re-create and migrate the e2e database from scratch on every run. */
export default async function globalSetup() {
  const target = new URL(E2E_ENV.DATABASE_URL);
  const name = decodeURIComponent(target.pathname.slice(1));
  const adminUrl = process.env.DATABASE_URL!;
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(`drop database if exists "${name}" with (force)`);
    await client.query(`create database "${name}"`);
  } finally {
    await client.end();
  }
  await runMigrations(E2E_ENV.DATABASE_URL);
}
