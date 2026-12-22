'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './icon';
import { isActive, NAV_ITEMS } from '@/lib/navigation/nav-items';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default';

/** Figma `Bottom nav` (14:388), 360 only. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-10 flex border-t border-border-default bg-bg-surface px-2 pt-1 pb-3 md:hidden"
    >
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md px-1 py-2 ${focusRing}`}
          >
            <span className={`flex rounded-full px-4 py-1 ${active ? 'bg-accent-subtle' : ''}`}>
              <Icon name={item.icon} />
            </span>
            <span
              className={`type-small-strong whitespace-nowrap ${active ? 'text-accent-text' : 'text-text-secondary'}`}
            >
              {item.short}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Figma `Top nav link` (14:130) row inside `Top bar/Tablet`, 768 only. */
export function TopNavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`type-body-strong flex items-center gap-2 rounded-md px-3 py-2 whitespace-nowrap ${
              active
                ? 'bg-accent-subtle text-accent-text'
                : 'text-text-secondary hover:bg-bg-subtle'
            } ${focusRing}`}
          >
            <Icon name={item.icon} />
            {item.short}
          </Link>
        );
      })}
    </nav>
  );
}

/** Figma `Nav item` rows inside `Nav sidebar` (4:152), 1440 only. */
export function SidebarLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex w-full flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`type-body-strong flex h-9 w-full items-center gap-3 rounded-md px-3 py-2 ${
              active
                ? 'bg-accent-subtle text-accent-text'
                : 'text-text-secondary hover:bg-bg-subtle'
            } ${focusRing}`}
          >
            <Icon name={item.icon} />
            {item.long}
          </Link>
        );
      })}
    </nav>
  );
}
