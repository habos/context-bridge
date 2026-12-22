/**
 * Building blocks of the Shares screen (Figma 4.1 to 4.1e), shared by the page, its loading
 * state and its error state. Mobile first: base styles are the 360 frame; md: is 768, xl: 1440.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_FILTERS, type StatusFilter } from '@context-bridge/shared';
import { Icon, type IconName } from '@/components/icon';
import { FILTER_LABELS, listHref, type ListParams, type ListTab } from '@/lib/share-view/format';

export const PAGE_PADDING = 'px-4 py-6 md:px-8 md:py-8 xl:px-12 xl:py-10';

export const SHARES_INTRO =
  'Context packages you sent and received. Sharing happens in your AI tool; you manage it here.';

/** Page header: titles, then search (below at 360, beside from 768). */
export function SharesHeader({ search }: { search: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-4 xl:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="type-heading tracking-[-0.3px] text-text-primary">Shares</h1>
        <p className="type-body text-text-secondary">{SHARES_INTRO}</p>
      </div>
      {search}
    </div>
  );
}

/** Figma `Search` field. A plain GET form, so it works before scripts load. */
export function ShareSearch({ params, disabled }: { params?: ListParams; disabled?: boolean }) {
  return (
    <form role="search" action="/" method="get" className="w-full md:w-65 md:shrink-0">
      {params?.tab === 'received' ? <input type="hidden" name="tab" value="received" /> : null}
      {params && params.status !== 'all' ? (
        <input type="hidden" name="status" value={params.status} />
      ) : null}
      {params && params.sort !== 'newest' ? (
        <input type="hidden" name="sort" value={params.sort} />
      ) : null}
      <label className="flex w-full items-center gap-2 rounded-md border border-border-default bg-bg-surface px-3 py-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-default">
        <Icon name="search" />
        <span className="sr-only">Search shares by title</span>
        <input
          type="search"
          name="q"
          defaultValue={params?.q ?? ''}
          maxLength={100}
          placeholder="Search shares"
          disabled={disabled}
          className="type-body min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-tertiary"
        />
      </label>
    </form>
  );
}

export interface StatValues {
  sent: string;
  received: string;
  expiring: string;
  sentNote?: string;
  receivedNote?: string;
  expiringNote?: string;
}

/**
 * Stats. 360: one compact card with three columns. 768: three cards. 1440: three cards with a
 * description line.
 */
export function ShareStats({ v, busy }: { v: StatValues; busy?: boolean }) {
  const cells = [
    { label: 'Sent', value: v.sent, note: v.sentNote },
    { label: 'Received', value: v.received, note: v.receivedNote },
    { label: 'Expiring soon', wide: 'Expiring in 7 days', value: v.expiring, note: v.expiringNote },
  ];
  return (
    <dl
      aria-busy={busy || undefined}
      className="flex rounded-lg border border-border-default bg-bg-surface p-3 text-center md:gap-4 md:border-0 md:bg-transparent md:p-0 md:text-left"
    >
      {cells.map((c) => (
        <div
          key={c.label}
          className="flex min-w-0 flex-1 flex-col-reverse items-center gap-0.5 px-2 py-1 md:flex-col md:items-start md:gap-2 md:rounded-lg md:border md:border-border-default md:bg-bg-surface md:p-6 md:shadow-[0_1px_2px_#17171c0f]"
        >
          <dt className="type-small w-full text-text-secondary md:type-small-strong md:text-text-tertiary">
            <span className={c.wide ? 'md:hidden' : undefined}>{c.label}</span>
            {c.wide ? <span className="hidden md:inline">{c.wide}</span> : null}
          </dt>
          <dd className="type-title w-full text-text-primary md:type-heading md:tracking-[-0.3px]">
            {busy ? (
              <span className="mx-auto block h-7 w-8 animate-pulse rounded-sm bg-bg-subtle md:mx-0 md:h-8" />
            ) : (
              c.value
            )}
          </dd>
          {c.note ? (
            <dd className="type-small hidden w-full text-text-secondary xl:block">{c.note}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** Figma `Tab`: Sent and Received, each with its count. Links, so the URL holds the state. */
export function ShareTabs({
  params,
  counts,
}: {
  params?: ListParams;
  counts?: Record<ListTab, number>;
}) {
  const tabs: { tab: ListTab; label: string }[] = [
    { tab: 'sent', label: 'Sent' },
    { tab: 'received', label: 'Received' },
  ];
  const current = params?.tab ?? 'sent';
  return (
    <nav aria-label="Sent or received" className="flex gap-2 border-b border-border-default">
      {tabs.map(({ tab, label }) => {
        const on = tab === current;
        const content = (
          <>
            <span
              className={
                on ? 'type-body-strong text-text-primary' : 'type-body text-text-secondary'
              }
            >
              {label}
            </span>
            {counts ? (
              <span
                className={`type-small-strong rounded-full px-2 py-0.5 ${on ? 'bg-accent-subtle text-accent-text' : 'bg-bg-subtle text-text-secondary'}`}
              >
                {counts[tab]}
              </span>
            ) : null}
          </>
        );
        const cls = `-mb-px flex items-center gap-2 px-1 py-3 ${on ? 'border-b-2 border-accent-default' : 'border-b-2 border-transparent'}`;
        return params ? (
          <Link
            key={tab}
            href={listHref(params, { tab, status: 'all', show: 20 })}
            aria-current={on ? 'page' : undefined}
            className={`${cls} rounded-t-sm focus-visible:outline-2 focus-visible:outline-accent-default`}
          >
            {content}
          </Link>
        ) : (
          <span key={tab} className={cls}>
            {content}
          </span>
        );
      })}
    </nav>
  );
}

const chipClass = (on: boolean) =>
  `type-small-strong shrink-0 rounded-full border px-3 py-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default ${
    on
      ? 'border-accent-default bg-accent-subtle text-accent-text'
      : 'border-border-default bg-bg-surface text-text-primary hover:bg-bg-subtle'
  }`;

/**
 * Figma `Status filter`: single-select chips. 360: one row that scrolls sideways, clipped at the
 * screen edge. 768 and up: chips wrap.
 */
export function StatusChips({
  params,
  counts,
}: {
  params?: ListParams;
  counts?: Record<StatusFilter, number>;
}) {
  return (
    <ul
      aria-label="Filter by status"
      className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-1 md:flex-wrap md:overflow-visible md:px-0"
    >
      {STATUS_FILTERS.map((f) => {
        const on = (params?.status ?? 'all') === f;
        const label = counts ? `${FILTER_LABELS[f]} ${counts[f]}` : FILTER_LABELS[f];
        return (
          <li key={f} className="shrink-0">
            {params ? (
              <Link
                href={listHref(params, { status: f, show: 20 })}
                aria-current={on ? 'true' : undefined}
                className={`${chipClass(on)} inline-block`}
              >
                {label}
              </Link>
            ) : (
              <span className={`${chipClass(on)} inline-block`}>{label}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Figma 4.1c and 4.1e: a centred card with a tinted icon, title, message and an action. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border-default bg-bg-surface px-4 py-8 text-center md:px-8 md:py-10">
      <span className="flex size-12 items-center justify-center rounded-full bg-accent-subtle">
        <Icon name={icon} />
      </span>
      <h2 className="type-subtitle text-text-primary">{title}</h2>
      <p className="type-body max-w-105 text-text-secondary">{children}</p>
      {action}
    </div>
  );
}
