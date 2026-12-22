import { describe, expect, it } from 'vitest';
import { auditRows } from './audit';

const at = (s: string) => new Date(s);

describe('auditRows', () => {
  it('builds the 4.2 trail, oldest first', () => {
    const rows = auditRows({
      sharedAt: at('2026-12-17T14:32:00Z'),
      expiresAt: at('2027-01-16T14:32:00Z'),
      sourceTool: 'Claude',
      recipients: [
        { email: 'priya@example.com', notifiedAt: at('2026-12-17T14:32:05Z') },
        { email: 'jordan@example.com', notifiedAt: at('2026-12-17T14:32:06Z') },
      ],
      audit: [
        {
          action: 'share.fetched',
          actorName: 'Priya Shah',
          at: at('2026-12-17T15:10:00Z'),
          details: { client: 'ChatGPT' },
        },
        { action: 'share.created', actorName: 'Sam Rivera', at: at('2026-12-17T14:32:00Z') },
      ],
    });
    expect(rows.map((r) => r.text)).toEqual([
      'Shared by Sam Rivera via Claude',
      'Expiry set to 16 Jan 2027 (30-day default)',
      'Email notice sent to priya@example.com and jordan@example.com',
      'Fetched by Priya Shah via ChatGPT',
    ]);
  });

  it('drops the first-expiry row once the expiry changed, and shows revoke', () => {
    const rows = auditRows({
      sharedAt: at('2026-12-17T14:32:00Z'),
      expiresAt: at('2027-03-15T23:59:00Z'),
      sourceTool: null,
      recipients: [],
      audit: [
        { action: 'share.created', actorName: 'Sam Rivera', at: at('2026-12-17T14:32:00Z') },
        {
          action: 'share.expiry_changed',
          actorName: 'Sam Rivera',
          at: at('2026-12-18T09:00:00Z'),
          details: { expiresAt: '2027-03-15T23:59:00Z' },
        },
        { action: 'share.revoked', actorName: 'Sam Rivera', at: at('2026-12-22T17:10:00Z') },
      ],
    });
    expect(rows.map((r) => [r.icon, r.text])).toEqual([
      ['send', 'Shared by Sam Rivera'],
      ['clock', 'Expiry changed to 15 Mar 2027'],
      ['x-muted', 'Revoked by Sam Rivera'],
    ]);
  });
});
