import { dropTestDatabases, prepareTemplate } from './database';

/** Vitest global setup for the integration project: migrate a fresh template once per run. */
export async function setup() {
  await dropTestDatabases();
  await prepareTemplate();
}

export async function teardown() {
  await dropTestDatabases();
}
