/**
 * Display rules for the Sent and Received lists and the share detail (Figma 4.1 to 4.2a).
 * Pure functions, so the copy and the edge cases are unit tested.
 * Dates show day month year in UTC, the same zone as the "23:59 UTC" expiry rule.
 */
import type { CONTEXT_TYPES } from '@context-bridge/shared';
import {
  MAX_EXPIRY_DAYS,
  SORT_OPTIONS,
  STATUS_FILTERS,
  type PrimaryStatus,
  type SortOption,
  type StatusFilter,
} from '@context-bridge/shared';
import type { BadgeTone } from '@/components/badge';

export const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number) => String(n).padStart(2, '0');

/** "16 Jan 2027" */
export function formatDate(iso: string | Date): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "17 Dec 2026, 15:10" */
export function formatDateTime(iso: string | Date): string {
  const d = new Date(iso);
  return `${formatDate(d)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "14:32" */
export function formatTime(iso: string | Date): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export const STATUS_BADGES: Record<PrimaryStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  expiring_soon: { label: 'Expiring soon', tone: 'warning' },
  expired: { label: 'Expired', tone: 'neutral' },
  revoked: { label: 'Revoked', tone: 'danger' },
};

export const FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'All',
  active: 'Active',
  fetched: 'Fetched',
  not_fetched: 'Not fetched',
  expiring_soon: 'Expiring soon',
  expired: 'Expired',
  revoked: 'Revoked',
};

export const SORT_LABELS: Record<SortOption, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  expiring_soonest: 'Expiring soonest',
  status: 'Status',
};

const TYPE_LABELS: Record<(typeof CONTEXT_TYPES)[number], string> = {
  meeting_recap: 'Meeting recap',
  decision: 'Decision',
  spec: 'Spec',
  notes: 'Notes',
  other: 'Other',
};

export function typeLabel(type: string): string {
  return (TYPE_LABELS as Record<string, string>)[type] ?? 'Other';
}

/**
 * A recipient's name is null until they fetch or download the share (backend #47), so a sender
 * cannot probe which addresses have accounts. Until then only the email shows.
 */
export function recipientLabel(r: { name: string | null; email: string }): string {
  return r.name ?? r.email;
}

export function fetchedSummary(recipients: { fetchedAt: string | null }[]): string {
  const n = recipients.filter((r) => r.fetchedAt !== null).length;
  return `${n} of ${recipients.length} fetched`;
}

interface MetaInput {
  status: PrimaryStatus;
  expiresAt: string;
}

/** The when-part of a row: "Expires 16 Jan 2027", "Expired 30 Nov 2026" or "Revoked". */
export function expiryPhrase(s: MetaInput): string {
  if (s.status === 'revoked') return 'Revoked';
  if (s.status === 'expired') return `Expired ${formatDate(s.expiresAt)}`;
  return `Expires ${formatDate(s.expiresAt)}`;
}

/** "1 of 2 fetched", or "not fetched yet" while a live share has no fetches (Figma 4.1). */
export function fetchedPhrase(
  s: MetaInput & { recipients: { fetchedAt: string | null }[] },
): string {
  const live = s.status === 'active' || s.status === 'expiring_soon';
  if (live && s.recipients.every((r) => r.fetchedAt === null)) return 'not fetched yet';
  return fetchedSummary(s.recipients);
}

/** Sent row meta at 360 and 768: "Expires 16 Jan 2027 · 1 of 2 fetched". */
export function sentMeta(s: MetaInput & { recipients: { fetchedAt: string | null }[] }): string {
  return `${expiryPhrase(s)} · ${fetchedPhrase(s)}`;
}

/** Up to two people, then a count: "Priya Shah, Alex Morgan, +1". */
export function peopleSummary(labels: string[], max = 2): string {
  if (labels.length <= max) return labels.join(', ');
  return `${labels.slice(0, max).join(', ')}, +${labels.length - max}`;
}

/** "today", "yesterday", "5 days ago". */
export function daysAgo(iso: string | Date, now: Date): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

/** "19 Dec", for the Expiring stat card. */
export function formatDayMonth(iso: string | Date): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// ---------------------------------------------------------------------------
// List URL state: /?tab=received&status=active&sort=oldest&q=roadmap&show=40
// ---------------------------------------------------------------------------

export const PAGE_SIZE = 20;
/** Highest "show" value a URL can ask for (the db reads at most 2000 rows per list). */
export const MAX_SHOW = 2000;

export type ListTab = 'sent' | 'received';

export interface ListParams {
  tab: ListTab;
  status: StatusFilter;
  sort: SortOption;
  q: string;
  show: number;
}

export const DEFAULT_LIST_PARAMS: ListParams = {
  tab: 'sent',
  status: 'all',
  sort: 'newest',
  q: '',
  show: PAGE_SIZE,
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Read list state from the URL. Anything unknown falls back to the default, never an error. */
export function parseListParams(raw: RawParams): ListParams {
  const tab = first(raw.tab);
  const status = first(raw.status);
  const sort = first(raw.sort);
  const q = (first(raw.q) ?? '').trim().slice(0, 100);
  const show = Number(first(raw.show));
  return {
    tab: tab === 'received' ? 'received' : 'sent',
    status: (STATUS_FILTERS as readonly string[]).includes(status ?? '')
      ? (status as StatusFilter)
      : 'all',
    sort: (SORT_OPTIONS as readonly string[]).includes(sort ?? '')
      ? (sort as SortOption)
      : 'newest',
    q,
    show:
      Number.isInteger(show) && show > PAGE_SIZE
        ? Math.min(Math.ceil(show / PAGE_SIZE) * PAGE_SIZE, MAX_SHOW)
        : PAGE_SIZE,
  };
}

/** The list URL for a state, leaving defaults out so links stay short. */
export function listHref(params: ListParams, changes: Partial<ListParams> = {}): string {
  const next = { ...params, ...changes };
  const qs = new URLSearchParams();
  if (next.tab !== 'sent') qs.set('tab', next.tab);
  if (next.status !== 'all') qs.set('status', next.status);
  if (next.sort !== 'newest') qs.set('sort', next.sort);
  if (next.q) qs.set('q', next.q);
  if (next.show !== PAGE_SIZE) qs.set('show', String(next.show));
  const s = qs.toString();
  return s ? `/?${s}` : '/';
}

// ---------------------------------------------------------------------------
// Expiry editor (Figma 4.2, error 4.2a)
// ---------------------------------------------------------------------------

/** The latest expiry a share may have: one year after it was shared. */
export function maxExpiry(sharedAt: string | Date): Date {
  return new Date(new Date(sharedAt).getTime() + MAX_EXPIRY_DAYS * DAY_MS);
}

/** Quick pick N days after sharing, as the 4.2 copy says ("30 days after sharing"). */
export function quickPickExpiry(sharedAt: string | Date, days: number): Date {
  return new Date(new Date(sharedAt).getTime() + days * DAY_MS);
}

export function quickPickLabel(days: number): string {
  return days === 365 ? '1 year' : `${days} days`;
}

/** "2027-01-16", the value of a native date input. */
export function toDateInputValue(d: string | Date): string {
  const x = new Date(d);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}

export type CustomDateResult = { ok: true; expiresAt: Date } | { ok: false; message: string };

/**
 * A custom date means access ends at 23:59 UTC that day, capped at one year after sharing.
 * The server checks again; this only gives the 4.2a message before a round trip.
 */
export function resolveCustomDate(
  value: string,
  sharedAt: string | Date,
  now: Date,
): CustomDateResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const max = maxExpiry(sharedAt);
  const tooLate = `Pick a date on or before ${formatDate(max)}. A share can last at most 1 year.`;
  if (!m) return { ok: false, message: 'Enter a date, like 16 Jan 2027.' };
  const end = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 0));
  if (Number.isNaN(end.getTime()) || toDateInputValue(end) !== value) {
    return { ok: false, message: 'Enter a date, like 16 Jan 2027.' };
  }
  if (end.getTime() <= now.getTime()) {
    return { ok: false, message: 'Pick a date after today.' };
  }
  if (toDateInputValue(end) > toDateInputValue(max)) return { ok: false, message: tooLate };
  return { ok: true, expiresAt: end.getTime() > max.getTime() ? max : end };
}

/** "30 days after sharing" when the expiry is a whole number of days after sharing. */
export function daysAfterSharing(sharedAt: string | Date, expiresAt: string | Date): string | null {
  const diff = new Date(expiresAt).getTime() - new Date(sharedAt).getTime();
  if (diff <= 0 || diff % DAY_MS !== 0) return null;
  const days = diff / DAY_MS;
  return days === 1 ? '1 day after sharing' : `${days} days after sharing`;
}

/** Human size: "1.2 KB · 42 lines of markdown". */
export function formatSize(size: { bytes: number; lines: number }): string {
  const b = size.bytes;
  const amount =
    b < 1024
      ? `${b} B`
      : b < 1024 * 1024
        ? `${(b / 1024).toFixed(1)} KB`
        : `${(b / 1048576).toFixed(1)} MB`;
  return `${amount} · ${size.lines} ${size.lines === 1 ? 'line' : 'lines'} of markdown`;
}

/**
 * Who loses access, for the revoke copy (Figma v4.10). Never names recipients, because a name is
 * unknown until that recipient fetches: "The recipient", "Both recipients", "All 3 recipients".
 */
export function revokeAudience(count: number): string {
  if (count <= 1) return 'The recipient';
  if (count === 2) return 'Both recipients';
  return `All ${count} recipients`;
}

/** "11 Jan 2027 (in 25 days)" for a live share's expiry (Figma 3.2). */
export function expiresIn(expiresAt: string | Date, now: Date): string {
  const days = Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS);
  const rel = days <= 0 ? 'today' : days === 1 ? 'in 1 day' : `in ${days} days`;
  return `${formatDate(expiresAt)} (${rel})`;
}

/** The prompt a recipient pastes into their AI (Figma 3.2, Option 1). */
export function samplePrompt(senderName: string, title: string, shareId: string): string {
  return `Get the context ${senderName} shared with me about the ${title} (share ID ${shareId})`;
}

/** "Alex" from "Alex Morgan"; the email when there is no name. */
export function firstName(name: string, email: string): string {
  return name.trim().split(/\s+/)[0] || email;
}

/** "Connected 2 Dec 2026 · last used today, 14:32" (Figma 4.3). */
export function toolMeta(connectedAt: Date, lastUsedAt: Date | null, now: Date): string {
  const used = !lastUsedAt
    ? 'not used yet'
    : toDateInputValue(lastUsedAt) === toDateInputValue(now)
      ? `last used today, ${formatTime(lastUsedAt)}`
      : `last used ${formatDate(lastUsedAt)}`;
  return `Connected ${formatDate(connectedAt)} · ${used}`;
}

const MONOGRAMS: Record<string, string> = { chatgpt: 'G', cursor: 'Cu', gemini: 'Ge' };

/** Tile letters for a tool (Figma 4.3: Claude "C", ChatGPT "G", Cursor "Cu"). */
export function toolMonogram(name: string): string {
  const key = name.trim().toLowerCase();
  return MONOGRAMS[key] ?? (name.trim()[0] ?? '?').toUpperCase();
}
