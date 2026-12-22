import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Every dashboard screen needs a session; signed-out visitors go to sign-in (frame 1.1). */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireSessionUser();
  return <AppShell user={user}>{children}</AppShell>;
}
