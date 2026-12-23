import Link from 'next/link';
import { SORT_OPTIONS } from '@context-bridge/shared';
import { buttonClasses } from '@/components/button';
import {
  EmptyState,
  PAGE_PADDING,
  SharesHeader,
  ShareSearch,
  ShareStats,
  ShareTabs,
  StatusChips,
} from '@/components/shares/list-parts';
import { ShareRows, type ListItem } from '@/components/shares/share-list';
import { GettingStarted } from '@/components/shares/getting-started';
import { SortMenu } from '@/components/shares/sort-menu';
import {
  daysAgo,
  FILTER_LABELS,
  formatDayMonth,
  listHref,
  PAGE_SIZE,
  parseListParams,
  type ListParams,
} from '@/lib/share-view/format';
import { loadSharesScreen, type DirectionSummary } from '@/lib/share-view/load';
import { requireSessionUser } from '@/lib/session';

/**
 * Shares (Figma 1.2 when there is nothing yet, 4.1 Sent, 4.1d Received, 4.1c/4.1g empty tabs, 4.1e/4.1h no matches).
 * Tab, status, sort, search and page size live in the URL, so every state has a link and
 * the screen works before scripts load. Loading is 4.1a (loading.tsx); errors are 4.1b (error.tsx).
 */
export default async function SharesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireSessionUser();
  const params = parseListParams(await searchParams);
  const now = new Date();
  const screen = await loadSharesScreen(user, params, now);
  if (!screen) throw new Error('Signed-in user has no account row.');
  const { list, sent, received } = screen;
  const noun = `${params.tab} share${list.total === 1 ? '' : 's'}`;
  const tabTotal = params.tab === 'sent' ? sent.total : received.total;

  if (sent.total === 0 && received.total === 0 && screen.toolCount === 0 && !params.q) {
    return (
      <div className={`flex flex-col gap-5 md:gap-6 ${PAGE_PADDING}`}>
        <SharesHeader search={null} />
        <GettingStarted email={user.email} />
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-5 md:gap-6 ${PAGE_PADDING}`}>
      <SharesHeader search={<ShareSearch params={params} />} />
      <ShareStats v={stats(sent, received, now)} />
      <ShareTabs params={params} counts={{ sent: sent.total, received: received.total }} />

      {tabTotal === 0 && !params.q ? (
        <EmptyTab tab={params.tab} email={user.email} />
      ) : (
        <>
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
            <StatusChips params={params} counts={list.counts} />
            <div className="flex items-center gap-3">
              <p className="type-small flex-1 text-text-secondary md:sr-only" aria-live="polite">
                {list.total} {noun}
              </p>
              <SortMenu
                current={params.sort}
                choices={SORT_OPTIONS.map((sort) => ({
                  sort,
                  href: listHref(params, { sort, show: PAGE_SIZE }),
                }))}
              />
            </div>
          </div>

          {list.items.length > 0 ? (
            <>
              <ShareRows tab={params.tab} items={list.items as ListItem[]} />
              <div className="flex items-center gap-3">
                <p className="type-small flex-1 text-text-tertiary">
                  Showing {list.items.length} of {list.total} {noun}
                </p>
                {list.nextCursor ? (
                  <Link
                    href={listHref(params, { show: params.show + PAGE_SIZE })}
                    scroll={false}
                    className={buttonClasses('secondary', 'sm')}
                  >
                    Load more
                  </Link>
                ) : null}
              </div>
            </>
          ) : (
            <NoMatches params={params} total={tabTotal} />
          )}
        </>
      )}
    </div>
  );
}

function stats(sent: DirectionSummary, received: DirectionSummary, now: Date) {
  const expiring = [...sent.expiringSoon, ...received.expiringSoon].sort((a, b) =>
    a.expiresAt.localeCompare(b.expiresAt),
  );
  const next = expiring[0];
  const last = received.newest;
  return {
    sent: String(sent.total),
    received: String(received.total),
    expiring: String(expiring.length),
    sentNote: `${sent.active} active · ${sent.revoked} revoked · ${sent.expired} expired`,
    receivedNote: last
      ? `Last one ${daysAgo(last.sharedAt, now)} from ${last.sender.name || last.sender.email}`
      : 'Nothing received yet',
    expiringNote: next
      ? `${next.title} on ${formatDayMonth(next.expiresAt)}`
      : 'Nothing expires in the next 7 days',
  };
}

/** 4.1c (Received) and 4.1g (Sent): the tab has no shares at all, so no filters either. */
function EmptyTab({ tab, email }: { tab: ListParams['tab']; email: string }) {
  return tab === 'received' ? (
    <EmptyState icon="inbox" title="Nothing shared with you yet">
      When someone shares context with {email}, it shows up here and you can ask your AI to fetch
      it. You get an email each time.
    </EmptyState>
  ) : (
    <EmptyState icon="send" title="Nothing sent yet">
      Ask your AI tool to share context with someone. You confirm the package before it&apos;s sent,
      and it shows up here.
    </EmptyState>
  );
}

/** 4.1h (search matches nothing) and 4.1e (status filter matches nothing). */
function NoMatches({ params, total }: { params: ListParams; total: number }) {
  if (params.q) {
    return (
      <EmptyState
        icon="search"
        title={`No ${params.tab} shares match “${params.q}”`}
        action={
          <Link href={listHref(params, { q: '', show: PAGE_SIZE })} className={buttonClasses()}>
            Clear search
          </Link>
        }
      >
        No share titles contain that text. Try other words, or clear the search.
      </EmptyState>
    );
  }
  const filter = FILTER_LABELS[params.status];
  return (
    <EmptyState
      icon="search"
      title={`No ${params.tab} shares match “${filter}”`}
      action={
        <Link
          href={listHref(params, { status: 'all', show: PAGE_SIZE })}
          className={buttonClasses()}
        >
          Clear filter
        </Link>
      }
    >
      {noMatchReason(params)} Try another status, or clear the filter to see all {total}.
    </EmptyState>
  );
}

function noMatchReason({ tab, status }: ListParams): string {
  const which = tab === 'sent' ? 'shares you sent' : 'shares you received';
  switch (status) {
    case 'expiring_soon':
      return `None of the ${which} expire in the next 7 days.`;
    case 'active':
      return `None of the ${which} are active.`;
    case 'fetched':
      return tab === 'sent'
        ? 'Nobody has fetched the shares you sent yet.'
        : "You haven't fetched any of the shares you received.";
    case 'not_fetched':
      return tab === 'sent'
        ? 'Every share you sent has been fetched.'
        : "You've fetched every share you received.";
    case 'expired':
      return `None of the ${which} have expired.`;
    case 'revoked':
      return `None of the ${which} were revoked.`;
    default:
      return '';
  }
}
