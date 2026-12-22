import {
  PAGE_PADDING,
  SharesHeader,
  ShareSearch,
  ShareStats,
  ShareTabs,
  StatusChips,
} from '@/components/shares/list-parts';

/** Figma 4.1a: filters without counts, skeleton stats and rows while the list loads. */
export default function SharesLoading() {
  return (
    <div className={`flex flex-col gap-5 md:gap-6 ${PAGE_PADDING}`} aria-busy>
      <SharesHeader search={<ShareSearch disabled />} />
      <ShareStats busy v={{ sent: '', received: '', expiring: '' }} />
      <ShareTabs />
      <StatusChips />
      <p className="type-small text-text-secondary md:hidden">Loading...</p>
      <ul className="flex flex-col gap-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <li
            key={i}
            className="flex flex-col gap-2 rounded-lg border border-border-default bg-bg-surface p-4"
          >
            <span className="h-5 w-2/3 animate-pulse rounded-sm bg-bg-subtle" />
            <span className="h-4 w-1/2 animate-pulse rounded-sm bg-bg-subtle" />
            <span className="h-4 w-1/3 animate-pulse rounded-sm bg-bg-subtle" />
          </li>
        ))}
      </ul>
      <p role="status" className="type-small text-text-tertiary">
        Loading your shares...
      </p>
    </div>
  );
}
