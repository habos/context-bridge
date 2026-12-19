import { handleListShares } from '@/lib/shares';
import { getShareRoutes } from '@/lib/shares-server';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleListShares(getShareRoutes(), req);
}
