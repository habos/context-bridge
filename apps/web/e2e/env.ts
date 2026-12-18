/**
 * Settings for the app under test. Fake on purpose: no real Google client, a throwaway secret, and
 * a database of its own so e2e runs never touch development data.
 */
export const E2E_PORT = 3100;

function e2eDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error('E2E tests need DATABASE_URL (see .env.example and docker-compose.yml).');
  const u = new URL(url);
  u.pathname = `${u.pathname}_e2e`;
  return u.toString();
}

export const E2E_ENV = {
  DATABASE_URL: e2eDatabaseUrl(),
  APP_URL: `http://localhost:${E2E_PORT}`,
  BETTER_AUTH_SECRET: 'e2e-only-secret-not-used-anywhere-else-0123456789',
  GOOGLE_CLIENT_ID: 'e2e-google-client-id',
  GOOGLE_CLIENT_SECRET: 'e2e-google-client-secret',
  MCP_RESOURCE_URL: 'http://localhost:3101/mcp',
  NEXT_TELEMETRY_DISABLED: '1',
} as const;
