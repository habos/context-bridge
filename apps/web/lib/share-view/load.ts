import 'server-only';
import {
  getShareDetail,
  getViewer,
  listConnectedTools,
  listShares,
  type ShareListItem,
} from '@context-bridge/db';
import { primaryStatus } from '@context-bridge/shared';
import { getDb } from '@/lib/db';
import type { SessionUser } from '@/lib/session';
import type { ListParams } from './format';

/** Everything the Shares screen (Figma 4.1, 4.1d) shows, for the signed-in user only. */
export interface SharesScreen {
  list: Awaited<ReturnType<typeof listShares>>;
  sent: DirectionSummary;
  received: DirectionSummary;
  /** Connected AI tools; with no shares either, the page shows Figma 1.2. */
  toolCount: number;
}

export interface DirectionSummary {
  total: number;
  active: number;
  revoked: number;
  expired: number;
  /** Live shares that expire within 7 days, soonest first. */
  expiringSoon: ShareListItem[];
  newest: ShareListItem | null;
}

function summarise(items: ShareListItem[]): DirectionSummary {
  const by = (s: ShareListItem['status']) => items.filter((i) => i.status === s);
  return {
    total: items.length,
    active: items.filter((i) => i.status === 'active' || i.status === 'expiring_soon').length,
    revoked: by('revoked').length,
    expired: by('expired').length,
    expiringSoon: by('expiring_soon').sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)),
    newest: items.reduce<ShareListItem | null>(
      (n, i) => (!n || i.sharedAt > n.sharedAt ? i : n),
      null,
    ),
  };
}

/**
 * Loads the list and the stat cards. Each page that calls this must have called
 * `requireSessionUser()` itself and pass that user here (security-devops rule).
 */
export async function loadSharesScreen(
  user: SessionUser,
  params: ListParams,
  now = new Date(),
): Promise<SharesScreen | null> {
  const db = getDb();
  const viewer = await getViewer(db, user.id);
  if (!viewer) return null;
  const everything = { status: 'all', sort: 'newest', limit: 2000 } as const;
  const [sentAll, receivedAll, list, tools] = await Promise.all([
    listShares(db, viewer, { direction: 'sent', ...everything }, now),
    listShares(db, viewer, { direction: 'received', ...everything }, now),
    listShares(
      db,
      viewer,
      {
        direction: params.tab,
        status: params.status,
        sort: params.sort,
        q: params.q || undefined,
        limit: params.show,
      },
      now,
    ),
    listConnectedTools(db, user.id),
  ]);
  return {
    list,
    sent: summarise(sentAll.items),
    received: summarise(receivedAll.items),
    toolCount: tools.length,
  };
}

/** Share detail for its sender (Figma 4.2). Null for anything else, so the page can 404. */
export async function loadSentShare(user: SessionUser, shareId: string, now = new Date()) {
  const db = getDb();
  const viewer = await getViewer(db, user.id);
  if (!viewer) return null;
  const detail = await getShareDetail(db, viewer, shareId);
  if (!detail || detail.role !== 'sender') return null;
  const fetched = detail.recipients.some((r) => r.firstFetchedAt !== null);
  return {
    ...detail,
    status: primaryStatus(
      {
        createdAt: detail.createdAt,
        expiresAt: detail.expiresAt,
        revokedAt: detail.revokedAt,
        fetched,
      },
      now,
    ),
  };
}

/**
 * Share detail for one of its recipients (Figma 3.2, 3.3, 3.3a). `sender` when the viewer sent it,
 * so the page can send them to /sent/<id>; null for anyone else, so the page can 404.
 */
export async function loadReceivedShare(user: SessionUser, shareId: string, now = new Date()) {
  const db = getDb();
  const viewer = await getViewer(db, user.id);
  if (!viewer) return null;
  const detail = await getShareDetail(db, viewer, shareId);
  if (!detail) return null;
  if (detail.role === 'sender') return 'sender' as const;
  const mine = detail.recipients[0] ?? null;
  return {
    ...detail,
    fetchedAt: mine?.firstFetchedAt ?? null,
    status: primaryStatus(
      {
        createdAt: detail.createdAt,
        expiresAt: detail.expiresAt,
        revokedAt: detail.revokedAt,
        fetched: !!mine?.firstFetchedAt,
      },
      now,
    ),
  };
}
