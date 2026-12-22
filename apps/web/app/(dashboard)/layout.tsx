import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Every dashboard screen needs a session; signed-out visitors go to sign-in (frame 1.1).
 *
 * This layout only guards the shell. Next renders layouts and pages in parallel, and a layout
 * never protects route handlers or server actions. So every page, route handler or server action
 * that loads or changes data calls `requireSessionUser()` itself (cached per request) and passes
 * that user to the user-scoped db functions.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireSessionUser();
  return <AppShell user={user}>{children}</AppShell>;
}
