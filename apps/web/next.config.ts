import type { NextConfig } from 'next';

const config: NextConfig = {
  // Self-contained server output so the Dockerfile can run it on any container host.
  output: 'standalone',
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  transpilePackages: ['@context-bridge/shared', '@context-bridge/db'],
  serverExternalPackages: ['pg'],
  async headers() {
    return [
      {
        // The consent screen must never be framed (clickjacking an "Allow" click).
        source: '/oauth/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default config;
