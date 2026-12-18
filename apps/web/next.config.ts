import type { NextConfig } from 'next';

const config: NextConfig = {
  // Self-contained server output so the Dockerfile can run it on any container host.
  output: 'standalone',
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  transpilePackages: ['@context-bridge/shared', '@context-bridge/db'],
  serverExternalPackages: ['pg'],
};

export default config;
