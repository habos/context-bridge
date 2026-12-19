import { handleExport } from '@/lib/account';
import { getAccountRoutes } from '@/lib/account-server';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return handleExport(getAccountRoutes(), req);
}
