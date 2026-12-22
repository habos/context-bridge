/**
 * Rows of the share detail audit trail (Figma 4.2, 4.2c), oldest first. Built from audit events,
 * which hold ids, codes and whitelisted details only, plus the recipients' notice times.
 */
import type { IconName } from '@/components/icon';
import { daysAfterSharing, formatDate } from './format';

export interface AuditInput {
  sharedAt: Date;
  expiresAt: Date;
  sourceTool: string | null;
  recipients: { email: string; notifiedAt: Date | null }[];
  audit: {
    action: string;
    actorName: string | null;
    at: Date;
    /** Whitelisted per action by the backend; optional because older events have none. */
    details?: { client?: string | null; expiresAt?: string | null } | null;
  }[];
}

export interface AuditRow {
  icon: IconName;
  text: string;
  at: Date;
}

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function auditRows(s: AuditInput): AuditRow[] {
  const rows: AuditRow[] = [];
  const events = [...s.audit].sort((a, b) => a.at.getTime() - b.at.getTime());
  const expiryChanged = events.some((e) => e.action === 'share.expiry_changed');

  for (const e of events) {
    const who = e.actorName ?? 'a recipient';
    const client = e.details?.client ?? null;
    switch (e.action) {
      case 'share.created': {
        const via = client ?? s.sourceTool;
        rows.push({
          icon: 'send',
          text: `Shared by ${e.actorName ?? 'you'}${via ? ` via ${via}` : ''}`,
          at: e.at,
        });
        // The first expiry is only known for sure while it was never changed.
        if (!expiryChanged) {
          const days = daysAfterSharing(s.sharedAt, s.expiresAt);
          rows.push({
            icon: 'clock',
            text: `Expiry set to ${formatDate(s.expiresAt)}${days === '30 days after sharing' ? ' (30-day default)' : ''}`,
            at: e.at,
          });
        }
        break;
      }
      case 'share.expiry_changed':
        rows.push({
          icon: 'clock',
          text: e.details?.expiresAt
            ? `Expiry changed to ${formatDate(e.details.expiresAt)}`
            : 'Expiry changed',
          at: e.at,
        });
        break;
      case 'share.fetched':
        rows.push({
          icon: 'check-muted',
          text: `Fetched by ${who}${client ? ` via ${client}` : ''}`,
          at: e.at,
        });
        break;
      case 'share.downloaded':
        rows.push({ icon: 'check-muted', text: `Downloaded by ${who}`, at: e.at });
        break;
      case 'share.revoked':
        rows.push({ icon: 'x-muted', text: `Revoked by ${e.actorName ?? 'you'}`, at: e.at });
        break;
      default:
        break;
    }
  }

  // Email notices: one row per send time, naming the addresses (the sender typed them).
  const byTime = new Map<number, string[]>();
  for (const r of s.recipients) {
    if (!r.notifiedAt) continue;
    const t = Math.floor(r.notifiedAt.getTime() / 60_000) * 60_000;
    byTime.set(t, [...(byTime.get(t) ?? []), r.email]);
  }
  for (const [t, emails] of byTime) {
    rows.push({ icon: 'mail', text: `Email notice sent to ${joinAnd(emails)}`, at: new Date(t) });
  }

  // Stable: rows at the same minute keep the order above (shared, expiry, notice).
  const order = (r: AuditRow) => Math.floor(r.at.getTime() / 60_000);
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => order(a.r) - order(b.r) || a.i - b.i)
    .map(({ r }) => r);
}
