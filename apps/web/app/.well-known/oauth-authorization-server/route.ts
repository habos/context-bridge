import { getOAuth } from '@/lib/oauth-server';
import { authorizationServerMetadata, json, preflight } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/** RFC 8414 metadata. MCP clients discover it from the MCP server's protected resource metadata. */
export function GET() {
  return json(authorizationServerMetadata(getOAuth().config), 200, {
    'Cache-Control': 'public, max-age=3600',
  });
}

export const OPTIONS = preflight;
