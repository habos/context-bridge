import { isExpired, isExpiringSoon } from './expiry';

/** Status filters on the Sent and Received lists (Figma 4.1 and 4.1d). */
export const STATUS_FILTERS = [
  'all',
  'active',
  'fetched',
  'not_fetched',
  'expiring_soon',
  'expired',
  'revoked',
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const SORT_OPTIONS = ['newest', 'oldest', 'expiring_soonest', 'status'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

/** The single badge a row shows, and the order used by "Sort: Status". */
export const PRIMARY_STATUS_ORDER = ['expiring_soon', 'active', 'expired', 'revoked'] as const;
export type PrimaryStatus = (typeof PRIMARY_STATUS_ORDER)[number];

export interface ShareStatusInput {
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  /**
   * Sent list: true when at least one recipient has fetched or downloaded it.
   * Received list: true when the viewer has fetched or downloaded it.
   */
  fetched: boolean;
}

export function primaryStatus(s: ShareStatusInput, now: Date): PrimaryStatus {
  if (s.revokedAt) return 'revoked';
  if (isExpired(s.expiresAt, now)) return 'expired';
  if (isExpiringSoon(s.expiresAt, now)) return 'expiring_soon';
  return 'active';
}

export function matchesStatusFilter(s: ShareStatusInput, filter: StatusFilter, now: Date): boolean {
  const status = primaryStatus(s, now);
  const live = status === 'active' || status === 'expiring_soon';
  switch (filter) {
    case 'all':
      return true;
    case 'active':
      return live;
    case 'fetched':
      return s.fetched;
    case 'not_fetched':
      return !s.fetched;
    case 'expiring_soon':
      return status === 'expiring_soon';
    case 'expired':
      return status === 'expired';
    case 'revoked':
      return status === 'revoked';
  }
}

export function compareShares(
  a: ShareStatusInput,
  b: ShareStatusInput,
  sort: SortOption,
  now: Date,
): number {
  const newest = b.createdAt.getTime() - a.createdAt.getTime();
  switch (sort) {
    case 'newest':
      return newest;
    case 'oldest':
      return -newest;
    case 'expiring_soonest':
      return a.expiresAt.getTime() - b.expiresAt.getTime() || newest;
    case 'status':
      return (
        PRIMARY_STATUS_ORDER.indexOf(primaryStatus(a, now)) -
          PRIMARY_STATUS_ORDER.indexOf(primaryStatus(b, now)) || newest
      );
  }
}
