/**
 * Sent and Received lists, shared by the MCP `list_shares` tool and the dashboard (Figma 4.1).
 * Metadata only. Filtering and sorting use the status rules in packages/shared.
 */
import {
  compareShares,
  matchesStatusFilter,
  primaryStatus,
  STATUS_FILTERS,
  type PrimaryStatus,
  type ShareStatusInput,
  type SortOption,
  type StatusFilter,
} from '@context-bridge/shared';
import type { Database } from './client';
import { listShareRows, type ShareListRow, type Viewer } from './share-access';

export interface ShareListOptions {
  direction: 'sent' | 'received';
  status: StatusFilter;
  sort: SortOption;
  cursor?: string | undefined;
  limit: number;
  /** Case-insensitive title search. Counts and paging apply to the matching shares. */
  q?: string | undefined;
}

export interface ShareListItem {
  shareId: string;
  title: string;
  type: string;
  tags: string[];
  sourceTool: string | null;
  status: PrimaryStatus;
  fetched: boolean;
  sharedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  sender: { name: string; email: string };
  /** Sent list: every recipient. Received list: only the viewer. */
  recipients: { email: string; name: string | null; fetchedAt: string | null }[];
}

export interface ShareList {
  items: ShareListItem[];
  /** How many shares each status filter chip would show (Figma 4.1 counts). */
  counts: Record<StatusFilter, number>;
  /** Shares matching the current filter. */
  total: number;
  nextCursor: string | null;
}

export class InvalidCursorError extends Error {}

/** Status inputs for one row, from the viewer's side (packages/shared/src/status.ts). */
export function statusInput(row: ShareListRow): ShareStatusInput {
  return {
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    fetched: row.recipients.some((r) => r.firstFetchedAt !== null),
  };
}

function encodeCursor(offset: number) {
  return Buffer.from(JSON.stringify({ o: offset })).toString('base64url');
}
function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  try {
    const o = (JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { o?: unknown }).o;
    if (typeof o === 'number' && Number.isInteger(o) && o >= 0) return o;
  } catch {
    // fall through
  }
  throw new InvalidCursorError('Invalid cursor.');
}

export async function listShares(
  db: Database,
  viewer: Viewer,
  opts: ShareListOptions,
  now = new Date(),
): Promise<ShareList> {
  const offset = decodeCursor(opts.cursor);
  const needle = opts.q?.trim().toLocaleLowerCase();
  const rows = (await listShareRows(db, viewer, opts.direction)).filter(
    (r) => !needle || r.title.toLocaleLowerCase().includes(needle),
  );

  const counts = Object.fromEntries(STATUS_FILTERS.map((f) => [f, 0])) as Record<
    StatusFilter,
    number
  >;
  for (const r of rows) {
    const s = statusInput(r);
    for (const f of STATUS_FILTERS) if (matchesStatusFilter(s, f, now)) counts[f]++;
  }

  const matching = rows
    .filter((r) => matchesStatusFilter(statusInput(r), opts.status, now))
    .sort((a, b) => compareShares(statusInput(a), statusInput(b), opts.sort, now));
  const page = matching.slice(offset, offset + opts.limit);

  return {
    items: page.map((r) => {
      const s = statusInput(r);
      return {
        shareId: r.shareId,
        title: r.title,
        type: r.type,
        tags: r.tags,
        sourceTool: r.sourceTool,
        status: primaryStatus(s, now),
        fetched: s.fetched,
        sharedAt: r.createdAt.toISOString(),
        expiresAt: r.expiresAt.toISOString(),
        revokedAt: r.revokedAt?.toISOString() ?? null,
        sender: { name: r.sender.name, email: r.sender.email },
        recipients: r.recipients.map((x) => ({
          email: x.email,
          name: x.name,
          fetchedAt: x.firstFetchedAt?.toISOString() ?? null,
        })),
      };
    }),
    counts,
    total: matching.length,
    nextCursor: offset + opts.limit < matching.length ? encodeCursor(offset + opts.limit) : null,
  };
}
