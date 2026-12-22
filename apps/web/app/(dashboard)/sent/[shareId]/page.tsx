import Link from 'next/link';
import { notFound } from 'next/navigation';
import { normalizeShareId } from '@context-bridge/shared';
import { Avatar } from '@/components/avatar';
import { Badge } from '@/components/badge';
import { Icon } from '@/components/icon';
import { CopyButton } from '@/components/shares/copy-button';
import { ExpiryEditor } from '@/components/shares/expiry-editor';
import { RevokeCard } from '@/components/shares/revoke-card';
import { auditRows, type AuditInput } from '@/lib/share-view/audit';
import {
  fetchedSummary,
  formatDate,
  formatDateTime,
  formatSize,
  formatTime,
  STATUS_BADGES,
  typeLabel,
} from '@/lib/share-view/format';
import { loadSentShare } from '@/lib/share-view/load';
import { requireSessionUser } from '@/lib/session';

const CARD = 'flex flex-col rounded-lg border border-border-default bg-bg-surface p-4 md:p-6';

/**
 * Sent share detail (Figma 4.2, 4.2a expiry error, 4.2b revoke confirm, 4.2c revoked or expired).
 * Only the sender sees this page; anyone else gets the same 404 as for a share that doesn't exist.
 * Metadata only: the content is never loaded here.
 */
export default async function SentSharePage({ params }: { params: Promise<{ shareId: string }> }) {
  const user = await requireSessionUser();
  const shareId = normalizeShareId((await params).shareId);
  if (!shareId) notFound();
  const share = await loadSentShare(user, shareId);
  if (!share) notFound();

  const live = share.status === 'active' || share.status === 'expiring_soon';
  const badge = STATUS_BADGES[share.status];
  const recipients = share.recipients.map((r) => ({
    ...r,
    name: (r as { name?: string | null }).name ?? null,
    fetchedAt: r.firstFetchedAt?.toISOString() ?? null,
  }));
  const size = (share as { size?: { bytes: number; lines: number } }).size;
  const rows = auditRows({
    sharedAt: share.createdAt,
    expiresAt: share.expiresAt,
    sourceTool: share.sourceTool,
    recipients: share.recipients,
    audit: share.audit as AuditInput['audit'],
  });

  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <header className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <nav aria-label="Breadcrumb" className="type-small text-text-tertiary">
            <Link href="/" className="hover:text-text-secondary hover:underline">
              Shares
            </Link>{' '}
            /{' '}
            <Link href="/" className="hover:text-text-secondary hover:underline">
              Sent
            </Link>
          </nav>
          <h1 className="type-heading tracking-[-0.3px] break-words text-text-primary">
            {share.title}
          </h1>
          <div className="flex flex-wrap gap-1.5">
            <Badge label={typeLabel(share.type)} tone="accent" />
            <Badge label={badge.label} tone={badge.tone} />
            {share.tags.map((t) => (
              <Badge key={t} label={`#${t}`} />
            ))}
          </div>
          <p className="type-small text-text-secondary">
            Shared by you on {formatDate(share.createdAt)} at {formatTime(share.createdAt)}
            {share.sourceTool ? ` · from ${share.sourceTool}` : ''}
          </p>
        </div>
        <CopyButton
          value={share.shareId}
          label="Copy share ID"
          icon="copy-muted"
          className="w-full md:w-auto"
        />
      </header>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="contents xl:flex xl:min-w-0 xl:flex-1 xl:flex-col xl:gap-6">
          <section aria-labelledby="recipients-title" className={`order-1 gap-2 ${CARD}`}>
            <div className="flex items-center gap-2">
              <h2 id="recipients-title" className="type-subtitle flex-1 text-text-primary">
                Recipients
              </h2>
              <p className="type-small text-text-secondary">{fetchedSummary(recipients)}</p>
            </div>
            <ul>
              {recipients.map((r) => (
                <li key={r.email} className="flex items-center gap-3 py-2">
                  <Avatar name={r.name} email={r.email} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="type-body-strong truncate text-text-primary">
                      {r.name ?? r.email}
                    </p>
                    {r.name ? (
                      <p className="type-small truncate text-text-secondary">{r.email}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    {r.fetchedAt ? (
                      <Badge label="Fetched" tone="success" />
                    ) : (
                      <Badge label="Not fetched yet" />
                    )}
                    <p className="type-small text-right text-text-tertiary">
                      {r.fetchedAt ? formatDateTime(r.fetchedAt) : '—'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="type-small text-text-tertiary">
              Fetch status shows here only. Nobody is notified when a share is fetched.
            </p>
          </section>

          <section aria-labelledby="audit-title" className={`order-4 ${CARD}`}>
            <h2 id="audit-title" className="type-subtitle text-text-primary">
              Audit trail
            </h2>
            <ol className="mt-1">
              {rows.map((row, i) => (
                <li
                  key={i}
                  className={`flex items-start gap-3 py-3 ${i === 0 ? 'pt-4' : 'border-t border-border-default'}`}
                >
                  <span className="shrink-0 rounded-full bg-bg-subtle p-1.5">
                    <Icon name={row.icon} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="type-body break-words text-text-primary">{row.text}</p>
                    <p className="type-small text-text-tertiary">
                      <time dateTime={row.at.toISOString()}>{formatDateTime(row.at)}</time>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="contents xl:flex xl:w-90 xl:shrink-0 xl:flex-col xl:gap-6">
          <div className="order-2">
            {live ? (
              <ExpiryEditor
                shareId={share.shareId}
                sharedAt={share.createdAt.toISOString()}
                expiresAt={share.expiresAt.toISOString()}
              />
            ) : (
              <section aria-labelledby="expiry-title" className={`gap-3 ${CARD}`}>
                <h2 id="expiry-title" className="type-subtitle text-text-primary">
                  Expiry
                </h2>
                <p className="type-small text-text-secondary">
                  {share.status === 'revoked' && share.revokedAt
                    ? `Revoked on ${formatDateTime(share.revokedAt)} UTC.`
                    : `Expired on ${formatDate(share.expiresAt)}.`}{' '}
                  Recipients can no longer fetch or download it.
                </p>
              </section>
            )}
          </div>

          <section aria-labelledby="details-title" className={`order-3 gap-3 ${CARD}`}>
            <h2 id="details-title" className="type-subtitle text-text-primary">
              Details
            </h2>
            <p className="type-small text-text-tertiary">Share ID</p>
            <div className="flex items-center gap-2">
              <p className="type-mono min-w-0 flex-1 truncate rounded-md border border-border-default bg-bg-subtle px-3 py-2 text-text-primary">
                {share.shareId}
              </p>
              <CopyButton value={share.shareId} label="Copy" className="shrink-0" />
            </div>
            {share.sourceTool ? (
              <div className="flex flex-col gap-0.5">
                <p className="type-small text-text-tertiary">Source tool</p>
                <p className="type-body text-text-primary">{share.sourceTool}</p>
              </div>
            ) : null}
            {size ? (
              <div className="flex flex-col gap-0.5">
                <p className="type-small text-text-tertiary">Size</p>
                <p className="type-body text-text-primary">{formatSize(size)}</p>
              </div>
            ) : null}
          </section>

          {live ? (
            <div className="order-5">
              <RevokeCard shareId={share.shareId} recipientCount={recipients.length} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
