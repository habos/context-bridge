import Link from 'next/link';
import type { ReactNode } from 'react';
import { BottomNav, SidebarLinks, TopNavLinks } from './app-nav';
import { Avatar } from './avatar';
import { Logo } from './logo';

export interface ShellUser {
  name: string;
  email: string;
}

/**
 * The signed-in frame around every dashboard screen (docs/design.md, Breakpoints):
 * - 360: `Top bar/Mobile` (14:150) and `Bottom nav` (14:388),
 * - 768 (`md:`): `Top bar/Tablet` (14:164) with nav links,
 * - 1440 (`xl:`): `Nav sidebar` (4:152), 248 wide, with the signed-in user at the bottom.
 */
export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col xl:flex-row">
      <a
        href="#main"
        className="type-body-strong sr-only z-20 rounded-md bg-bg-surface px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-10 flex h-14 items-center gap-6 border-b border-border-default bg-bg-surface px-4 py-3 md:h-16 md:px-6 xl:hidden">
        <Link href="/" aria-label="context-bridge home" className="rounded-md">
          <Logo />
        </Link>
        <div className="hidden md:flex">
          <TopNavLinks />
        </div>
        <div className="flex-1" />
        <Link href="/account" aria-label={`Account settings for ${user.name || user.email}`}>
          <Avatar name={user.name} email={user.email} />
        </Link>
      </header>

      <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col gap-6 border-r border-border-default bg-bg-surface px-4 py-5 xl:flex">
        <Link href="/" aria-label="context-bridge home" className="rounded-md">
          <Logo />
        </Link>
        <SidebarLinks />
        <div className="flex-1" />
        <div className="flex w-full items-center gap-3 overflow-hidden rounded-md border border-border-default px-2 py-3">
          <Avatar name={user.name} email={user.email} />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="type-body-strong truncate text-text-primary">{user.name || user.email}</p>
            <p className="type-small truncate text-text-tertiary">{user.email}</p>
          </div>
        </div>
      </aside>

      <main id="main" className="flex min-w-0 flex-1 flex-col">
        {children}
      </main>

      <BottomNav />
    </div>
  );
}
