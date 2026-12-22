/**
 * The rows of the Sent and Received lists. 360 and 768: `Share list item` cards (Figma 4.1, 4.1d).
 * 1440: the `Table` with Title, Recipients or From, Status, Expires and Sent or Received columns.
 * Both are rendered; CSS shows one. Each row opens the share: /sent/<id> or /received/<id>.
 */
import Link from 'next/link';
import type { ShareListItem } from '@context-bridge/db';
import { Badge } from '@/components/badge';
import { Icon } from '@/components/icon';
import {
  expiryPhrase,
  fetchedPhrase,
  formatDate,
  peopleSummary,
  recipientLabel,
  sentMeta,
  STATUS_BADGES,
  typeLabel,
  type ListTab,
} from '@/lib/share-view/format';

/** List item as the API returns it; source tool and tags arrive with a later backend change. */
export type ListItem = ShareListItem & {
  sourceTool?: string | null;
  tags?: string[];
  recipients: { email: string; name?: string | null; fetchedAt: string | null }[];
};

const hrefFor = (tab: ListTab, id: string) => `/${tab}/${id}`;

function people(tab: ListTab, item: ListItem): string {
  if (tab === 'received') return item.sender.name || item.sender.email;
  return peopleSummary(
    item.recipients.map((r) => recipientLabel({ name: r.name ?? null, email: r.email })),
  );
}

/** 1440 subtitle: "Meeting recap · from Claude · 1 of 2 fetched" or "Spec · from Cursor · #payments". */
function tableMeta(tab: ListTab, item: ListItem): string {
  const parts = [typeLabel(item.type)];
  if (item.sourceTool) parts.push(`from ${item.sourceTool}`);
  if (tab === 'sent') parts.push(fetchedPhrase(item));
  else if (item.tags?.length) parts.push(item.tags.map((t) => `#${t}`).join(' '));
  return parts.join(' · ');
}

export function ShareRows({ tab, items }: { tab: ListTab; items: ListItem[] }) {
  return (
    <>
      <ul className="flex flex-col gap-3 xl:hidden">
        {items.map((item) => {
          const badge = STATUS_BADGES[item.status];
          return (
            <li key={item.shareId}>
              <Link
                href={hrefFor(tab, item.shareId)}
                className="flex items-center gap-3 rounded-lg border border-border-default bg-bg-surface p-4 hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <p className="type-body-strong min-w-0 flex-1 text-text-primary">
                      {item.title}
                    </p>
                    <Badge label={badge.label} tone={badge.tone} />
                  </div>
                  <p className="type-small truncate text-text-secondary">
                    {tab === 'sent' ? 'To ' : 'From '}
                    {people(tab, item)}
                  </p>
                  <p className="type-small text-text-tertiary">
                    {tab === 'sent' ? sentMeta(item) : expiryPhrase(item)}
                  </p>
                </div>
                <Icon name="chevron-right" />
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="hidden overflow-hidden rounded-lg border border-border-default bg-bg-surface xl:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead className="bg-bg-subtle">
            <tr className="type-small-strong text-text-tertiary">
              <th scope="col" className="px-4 py-2 font-medium">
                Title
              </th>
              <th scope="col" className="w-55 px-4 py-2 font-medium">
                {tab === 'sent' ? 'Recipients' : 'From'}
              </th>
              <th scope="col" className="w-30 px-4 py-2 font-medium">
                Status
              </th>
              <th scope="col" className="w-35 px-4 py-2 font-medium">
                Expires
              </th>
              <th scope="col" className="w-30 px-4 py-2 font-medium">
                {tab === 'sent' ? 'Sent' : 'Received'}
              </th>
              <th scope="col" className="w-13 py-2 pr-4">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const badge = STATUS_BADGES[item.status];
              return (
                <tr
                  key={item.shareId}
                  className="relative border-t border-border-default focus-within:bg-bg-subtle hover:bg-bg-subtle"
                >
                  <td className="p-4">
                    <Link
                      href={hrefFor(tab, item.shareId)}
                      className="type-body-strong block truncate text-text-primary outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent-default"
                    >
                      {item.title}
                    </Link>
                    <p className="type-small mt-0.5 truncate text-text-tertiary">
                      {tableMeta(tab, item)}
                    </p>
                  </td>
                  <td className="type-body truncate px-4 text-text-primary">{people(tab, item)}</td>
                  <td className="px-4">
                    <Badge label={badge.label} tone={badge.tone} />
                  </td>
                  <td className="type-body truncate px-4 text-text-secondary">
                    {item.status === 'revoked' ? '—' : formatDate(item.expiresAt)}
                  </td>
                  <td className="type-body truncate px-4 text-text-secondary">
                    {formatDate(item.sharedAt)}
                  </td>
                  <td className="py-4 pr-4">
                    <Icon name="chevron-right-muted" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
