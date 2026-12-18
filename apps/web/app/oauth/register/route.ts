import { getOAuth } from '@/lib/oauth-server';
import { handleRegister, preflight } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return handleRegister(getOAuth(), req);
}

export const OPTIONS = preflight;
