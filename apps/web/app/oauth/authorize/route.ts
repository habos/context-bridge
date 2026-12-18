import { getOAuth } from '@/lib/oauth-server';
import { handleAuthorize, handleConsentDecision } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleAuthorize(getOAuth(), req);
}

/** The consent screen's form posts here. */
export function POST(req: Request) {
  return handleConsentDecision(getOAuth(), req);
}
