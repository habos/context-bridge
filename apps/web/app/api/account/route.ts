import { handleDeleteAccount } from '@/lib/account';
import { getAccountRoutes } from '@/lib/account-server';

export const dynamic = 'force-dynamic';

export function DELETE(req: Request) {
  return handleDeleteAccount(getAccountRoutes(), req);
}
