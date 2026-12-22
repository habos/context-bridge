import { describe, expect, it } from 'vitest';
import {
  daysAfterSharing,
  formatDate,
  formatDateTime,
  formatSize,
  listHref,
  MAX_SHOW,
  PAGE_SIZE,
  parseListParams,
  peopleSummary,
  daysAgo,
  recipientLabel,
  resolveCustomDate,
  revokeAudience,
  sentMeta,
  typeLabel,
} from './format';

const SHARED = '2026-12-17T14:32:00.000Z';

describe('dates', () => {
  it('formats day month year and time in UTC', () => {
    expect(formatDate('2027-01-16T14:32:00Z')).toBe('16 Jan 2027');
    expect(formatDateTime('2026-12-17T15:10:00Z')).toBe('17 Dec 2026, 15:10');
    expect(formatDateTime('2026-12-17T23:59:00-02:00')).toBe('18 Dec 2026, 01:59');
  });
});

describe('row copy', () => {
  it('shows the email until a recipient has a name', () => {
    expect(recipientLabel({ name: null, email: 'p@example.com' })).toBe('p@example.com');
    expect(recipientLabel({ name: 'Priya Shah', email: 'p@example.com' })).toBe('Priya Shah');
  });

  it('builds the sent meta line for each status', () => {
    const recipients = [{ fetchedAt: '2026-12-17T15:10:00Z' }, { fetchedAt: null }];
    expect(sentMeta({ status: 'active', expiresAt: '2027-01-16T14:32:00Z', recipients })).toBe(
      'Expires 16 Jan 2027 · 1 of 2 fetched',
    );
    expect(sentMeta({ status: 'revoked', expiresAt: '2027-01-16T00:00:00Z', recipients })).toBe(
      'Revoked · 1 of 2 fetched',
    );
    expect(
      sentMeta({
        status: 'expired',
        expiresAt: '2026-11-30T10:00:00Z',
        recipients: [recipients[1]!],
      }),
    ).toBe('Expired 30 Nov 2026 · 0 of 1 fetched');
    expect(
      sentMeta({
        status: 'active',
        expiresAt: '2027-02-27T00:00:00Z',
        recipients: [recipients[1]!],
      }),
    ).toBe('Expires 27 Feb 2027 · not fetched yet');
  });

  it('summarises people and days', () => {
    expect(peopleSummary(['Priya Shah', 'Alex Morgan', 'j@x.com'])).toBe(
      'Priya Shah, Alex Morgan, +1',
    );
    expect(peopleSummary(['Priya Shah'])).toBe('Priya Shah');
    const now = new Date('2026-12-22T12:00:00Z');
    expect(daysAgo('2026-12-17T14:00:00Z', now)).toBe('4 days ago');
    expect(daysAgo('2026-12-21T11:00:00Z', now)).toBe('yesterday');
    expect(daysAgo('2026-12-22T01:00:00Z', now)).toBe('today');
  });

  it('labels context types and falls back to Other', () => {
    expect(typeLabel('meeting_recap')).toBe('Meeting recap');
    expect(typeLabel('mystery')).toBe('Other');
  });

  it('says who loses access on revoke without naming anyone', () => {
    expect(revokeAudience(1)).toBe('The recipient');
    expect(revokeAudience(2)).toBe('Both recipients');
    expect(revokeAudience(5)).toBe('All 5 recipients');
  });

  it('formats the package size', () => {
    expect(formatSize({ bytes: 1229, lines: 42 })).toBe('1.2 KB · 42 lines of markdown');
    expect(formatSize({ bytes: 80, lines: 1 })).toBe('80 B · 1 line of markdown');
  });
});

describe('list URL state', () => {
  it('falls back to defaults for anything unknown', () => {
    expect(
      parseListParams({ tab: 'x', status: 'nope', sort: ['oldest', 'newest'], show: '-4' }),
    ).toEqual({
      tab: 'sent',
      status: 'all',
      sort: 'oldest',
      q: '',
      show: PAGE_SIZE,
    });
  });

  it('rounds show to whole pages and caps it', () => {
    expect(parseListParams({ show: '25' }).show).toBe(40);
    expect(parseListParams({ show: '999999' }).show).toBe(MAX_SHOW);
  });

  it('trims and caps the search', () => {
    expect(parseListParams({ q: '  roadmap ' }).q).toBe('roadmap');
    expect(parseListParams({ q: 'x'.repeat(150) }).q).toHaveLength(100);
  });

  it('leaves defaults out of links', () => {
    const p = parseListParams({});
    expect(listHref(p)).toBe('/');
    expect(listHref(p, { tab: 'received', status: 'expiring_soon', q: 'a b' })).toBe(
      '/?tab=received&status=expiring_soon&q=a+b',
    );
    expect(listHref(p, { show: 40, sort: 'status' })).toBe('/?sort=status&show=40');
  });
});

describe('expiry editor', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('ends a custom date at 23:59 UTC', () => {
    expect(resolveCustomDate('2027-03-15', SHARED, now)).toEqual({
      ok: true,
      expiresAt: new Date('2027-03-15T23:59:00Z'),
    });
  });

  it('refuses a date more than a year after sharing (4.2a)', () => {
    expect(resolveCustomDate('2027-12-18', SHARED, now)).toEqual({
      ok: false,
      message: 'Pick a date on or before 17 Dec 2027. A share can last at most 1 year.',
    });
  });

  it('caps the last allowed day at exactly one year', () => {
    expect(resolveCustomDate('2027-12-17', SHARED, now)).toEqual({
      ok: true,
      expiresAt: new Date('2027-12-17T14:32:00Z'),
    });
  });

  it('refuses past dates and nonsense', () => {
    expect(resolveCustomDate('2026-12-21', SHARED, now)).toMatchObject({ ok: false });
    expect(resolveCustomDate('2027-02-30', SHARED, now)).toMatchObject({ ok: false });
    expect(resolveCustomDate('', SHARED, now)).toMatchObject({ ok: false });
  });

  it('describes whole days after sharing', () => {
    expect(daysAfterSharing(SHARED, '2027-01-16T14:32:00Z')).toBe('30 days after sharing');
    expect(daysAfterSharing(SHARED, '2027-01-16T23:59:00Z')).toBeNull();
  });
});

describe('received view copy', () => {
  it('counts days to expiry and builds the sample prompt', async () => {
    const { expiresIn, samplePrompt, firstName } = await import('./format');
    const now = new Date('2026-12-17T09:00:00Z');
    expect(expiresIn('2027-01-11T09:15:00Z', now)).toBe('11 Jan 2027 (in 26 days)');
    expect(expiresIn('2026-12-18T08:00:00Z', now)).toBe('18 Dec 2026 (in 1 day)');
    expect(samplePrompt('Jordan Lee', 'Payments API spec', '4tnm2nq8')).toBe(
      'Get the context Jordan Lee shared with me about the Payments API spec (share ID 4tnm2nq8)',
    );
    expect(firstName('Alex Morgan', 'a@x.com')).toBe('Alex');
    expect(firstName('', 'a@x.com')).toBe('a@x.com');
  });
});

describe('connected tools copy', () => {
  it('describes connection and last use', async () => {
    const { toolMeta, toolMonogram } = await import('./format');
    const now = new Date('2026-12-17T18:00:00Z');
    expect(toolMeta(new Date('2026-12-02T10:00:00Z'), new Date('2026-12-17T14:32:00Z'), now)).toBe(
      'Connected 2 Dec 2026 · last used today, 14:32',
    );
    expect(toolMeta(new Date('2026-12-05T10:00:00Z'), new Date('2026-12-16T09:00:00Z'), now)).toBe(
      'Connected 5 Dec 2026 · last used 16 Dec 2026',
    );
    expect(toolMeta(new Date('2026-12-05T10:00:00Z'), null, now)).toBe(
      'Connected 5 Dec 2026 · not used yet',
    );
    expect([toolMonogram('Claude'), toolMonogram('ChatGPT'), toolMonogram('Cursor')]).toEqual([
      'C',
      'G',
      'Cu',
    ]);
  });
});
