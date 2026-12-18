import { getOAuth } from '@/lib/oauth-server';
import { handleToken, preflight } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return handleToken(getOAuth(), req);
}

export const OPTIONS = preflight;
