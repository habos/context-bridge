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
          // same-origin, not no-referrer: under no-referrer the browser sends `Origin: null` on the
          // consent form POST, which the same-origin check on /oauth/authorize then refuses.
          // Nothing is sent to the tool's host on the redirect back.
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default config;
