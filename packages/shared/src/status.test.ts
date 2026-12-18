import { describe, expect, it } from 'vitest';
import { compareShares, matchesStatusFilter, primaryStatus, type ShareStatusInput } from './status';

const now = new Date('2026-12-18T12:00:00Z');
const d = (n: number) => new Date(now.getTime() + n * 86_400_000);
const share = (p: Partial<ShareStatusInput>): ShareStatusInput => ({
  createdAt: d(-1),
  expiresAt: d(29),
  revokedAt: null,
  fetched: false,
  ...p,
});

describe('primaryStatus', () => {
  it('ranks revoked over expired over expiring soon', () => {
    expect(primaryStatus(share({ revokedAt: d(-1), expiresAt: d(-2) }), now)).toBe('revoked');
    expect(primaryStatus(share({ expiresAt: d(-1) }), now)).toBe('expired');
    expect(primaryStatus(share({ expiresAt: d(3) }), now)).toBe('expiring_soon');
    expect(primaryStatus(share({}), now)).toBe('active');
  });
});

describe('matchesStatusFilter', () => {
  it('counts expiring-soon shares as active', () =>
    expect(matchesStatusFilter(share({ expiresAt: d(3) }), 'active', now)).toBe(true));
  it('does not count revoked shares as active', () =>
    expect(matchesStatusFilter(share({ revokedAt: d(-1) }), 'active', now)).toBe(false));
  it('filters by fetched', () => {
    expect(matchesStatusFilter(share({ fetched: true }), 'fetched', now)).toBe(true);
    expect(matchesStatusFilter(share({ fetched: true }), 'not_fetched', now)).toBe(false);
  });
});

describe('compareShares', () => {
  it('sorts by status order, then newest', () => {
    const list = [
      share({ revokedAt: d(-1) }),
      share({ expiresAt: d(-1) }),
      share({}),
      share({ expiresAt: d(2) }),
    ];
    const sorted = [...list].sort((a, b) => compareShares(a, b, 'status', now));
    expect(sorted.map((s) => primaryStatus(s, now))).toEqual([
      'expiring_soon',
      'active',
      'expired',
      'revoked',
    ]);
  });
});
