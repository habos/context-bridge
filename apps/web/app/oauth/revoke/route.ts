import { getOAuth } from '@/lib/oauth-server';
import { handleRevoke, preflight } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return handleRevoke(getOAuth(), req);
}

export const OPTIONS = preflight;
