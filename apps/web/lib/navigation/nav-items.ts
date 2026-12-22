import type { IconName } from '@/components/icon';

/** The three destinations of the dashboard, in the order of the Figma nav components. */
export const NAV_ITEMS = [
  { href: '/', icon: 'inbox', short: 'Shares', long: 'Shares' },
  { href: '/tools', icon: 'tools', short: 'AI tools', long: 'Connected AI tools' },
  { href: '/account', icon: 'account', short: 'Account', long: 'Account settings' },
] as const satisfies readonly { href: string; icon: IconName; short: string; long: string }[];

/** Share detail and received share pages belong to the Shares section. */
export function isActive(href: string, pathname: string): boolean {
  if (href === '/') {
    return pathname === '/' || pathname.startsWith('/sent/') || pathname.startsWith('/received/');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
