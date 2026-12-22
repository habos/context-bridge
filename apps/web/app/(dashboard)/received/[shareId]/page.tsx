import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { normalizeShareId } from '@context-bridge/shared';
import { Avatar } from '@/components/avatar';
import { Badge } from '@/components/badge';
import { Banner } from '@/components/banner';
import { buttonClasses } from '@/components/button';
import { Icon } from '@/components/icon';
import { CopyButton } from '@/components/shares/copy-button';
import {
  expiresIn,
  firstName,
  formatDate,
  formatDateTime,
  formatSize,
  samplePrompt,
  STATUS_BADGES,
  typeLabel,
} from '@/lib/share-view/format';
import { loadReceivedShare } from '@/lib/share-view/load';
import { requireSessionUser } from '@/lib/session';

const CARD = 'flex flex-col gap-4 rounded-lg border border-border-default bg-bg-surface p-4 md:p-6';

/**
 * Received share (Figma 3.2 live, 3.3 revoked, 3.3a expired). Target of the email notice link.
 * Never shows the content: the recipient asks their AI for it or downloads the .md file, and the
 * download is offered only while the share is live. Anyone but a recipient gets a 404.
 */
export default async function ReceivedSharePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const user = await requireSessionUser();
  const shareId = normalizeShareId((await params).shareId);
  if (!shareId) notFound();
  const share = await loadReceivedShare(user, shareId);
  if (share === 'sender') redirect(`/sent/${shareId}`);
  if (!share) notFound();

  const now = new Date();
  const live = share.status === 'active' || share.status === 'expiring_soon';
  const badge = STATUS_BADGES[share.status];
  const sender = share.sender.name || share.sender.email;
  const first = firstName(share.sender.name, share.sender.email);
  const size = (share as { size?: { bytes: number; lines: number } }).size;
  const fileName = `context-bridge-${share.shareId}.md`;

  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <header className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <nav aria-label="Breadcrumb" className="type-small text-text-tertiary">
            <Link href="/" className="hover:text-text-secondary hover:underline">
              Shares
            </Link>{' '}
            /{' '}
            <Link href="/?tab=received" className="hover:text-text-secondary hover:underline">
              Received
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
            Shared with you by {sender} on {formatDate(share.createdAt)}
            {share.sourceTool ? ` · from ${share.sourceTool}` : ''}
          </p>
        </div>
        {live ? (
          <CopyButton
            value={share.shareId}
            label="Copy share ID"
            icon="copy-muted"
            className="w-full md:w-auto"
          />
        ) : null}
      </header>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {live ? (
            <>
              <div className="flex flex-col gap-1">
                <h2 className="type-subtitle text-text-primary">Two ways to get it</h2>
                <p className="type-body text-text-secondary">
                  The content isn&apos;t shown here. Ask your AI for it, or download it as a
                  markdown file.
                </p>
              </div>

              <section aria-labelledby="ask-title" className={CARD}>
                <h3 id="ask-title" className="type-subtitle text-text-primary">
                  Option 1: Ask your AI
                </h3>
                <p className="type-body text-text-secondary">
                  Paste this prompt into your AI and the share loads straight into your chat.
                </p>
                <div className="flex flex-col items-start gap-3 rounded-md bg-accent-subtle px-4 py-3">
                  <p className="type-body text-accent-text">
                    {samplePrompt(sender, share.title, share.shareId)}
                  </p>
                  <CopyButton
                    value={samplePrompt(sender, share.title, share.shareId)}
                    label="Copy prompt"
                    small
                  />
                </div>
                <p className="type-body-strong text-text-primary">Or give your AI the share ID</p>
                <div className="flex items-center gap-2">
                  <p className="type-mono min-w-0 flex-1 truncate rounded-md border border-border-default bg-bg-subtle px-3 py-2 text-text-primary">
                    {share.shareId}
                  </p>
                  <CopyButton value={share.shareId} label="Copy" className="shrink-0" />
                </div>
                <p className="type-small flex items-start gap-2 text-text-secondary">
                  <Icon name="tools" />
                  <span>
                    Your AI needs the read permission for context-bridge. Check{' '}
                    <Link href="/tools" className="underline hover:text-text-primary">
                      Connected AI tools
                    </Link>
                    .
                  </span>
                </p>
              </section>

              <section aria-labelledby="download-title" className={CARD}>
                <h3 id="download-title" className="type-subtitle text-text-primary">
                  Option 2: Download .md
                </h3>
                <p className="type-body text-text-secondary">
                  Save the share as a .md file to keep or add to any tool. Downloads are only here
                  in your dashboard, never in the email.
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <a
                    href={`/api/shares/${share.shareId}/download`}
                    download={fileName}
                    className={buttonClasses('primary')}
                  >
                    <Icon name="download-on-accent" />
                    Download .md
                  </a>
                  <p className="type-small text-text-tertiary">
                    {fileName}
                    {size ? ` · ${formatSize(size).split(' · ')[0]}` : ''}
                  </p>
                </div>
              </section>
            </>
          ) : (
            <>
              {share.status === 'revoked' ? (
                <Banner
                  title={`${sender} revoked this share`}
                  message={`Revoked on ${formatDate(share.revokedAt!)}. It can't be fetched any more, and your AI will tell you so if you ask for it. Ask ${first} to share it again if you still need it.`}
                />
              ) : (
                <Banner
                  tone="warning"
                  title={`This share expired on ${formatDate(share.expiresAt)}`}
                  message={`Every share has an expiry date. This one can't be fetched any more. Ask ${first} to share it again if you still need it.`}
                />
              )}
              <section aria-labelledby="download-title" className={CARD}>
                <h2 id="download-title" className="type-subtitle text-text-primary">
                  Download .md
                </h2>
                <p className="type-body text-text-secondary">
                  {share.status === 'revoked'
                    ? `Download unavailable. ${first} revoked this share, so it can't be downloaded or fetched any more.`
                    : `Download unavailable. This share expired on ${formatDate(share.expiresAt)}, so it can't be downloaded or fetched any more.`}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <button type="button" disabled className={buttonClasses('secondary')}>
                    <Icon name="download" />
                    Download .md
                  </button>
                  <p className="type-small text-text-tertiary">
                    {share.status === 'revoked'
                      ? 'Unavailable after revoke'
                      : 'Unavailable after expiry'}
                  </p>
                </div>
              </section>
            </>
          )}
        </div>

        <section aria-labelledby="details-title" className={`xl:w-85 xl:shrink-0 ${CARD}`}>
          <h2 id="details-title" className="type-subtitle text-text-primary">
            Details
          </h2>
          <div className="flex flex-col gap-1.5">
            <p className="type-small text-text-tertiary">Shared by</p>
            <div className="flex items-center gap-2">
              <Avatar name={share.sender.name} email={share.sender.email} />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="type-body-strong truncate text-text-primary">{sender}</p>
                <p className="type-small truncate text-text-secondary">{share.sender.email}</p>
              </div>
            </div>
          </div>
          <Field label="Share ID" mono value={share.shareId} />
          <Field label="Type" value={typeLabel(share.type)} />
          {live && share.tags.length ? (
            <Field label="Tags" value={share.tags.map((t) => `#${t}`).join(', ')} />
          ) : null}
          {live && share.sourceTool ? <Field label="Source tool" value={share.sourceTool} /> : null}
          <Field label="Shared" value={formatDateTime(share.createdAt)} />
          {share.status === 'revoked' ? (
            <Field label="Revoked" value={formatDateTime(share.revokedAt!)} />
          ) : share.status === 'expired' ? (
            <Field label="Expired" value={`${formatDateTime(share.expiresAt)} UTC`} />
          ) : (
            <Field label="Expires" value={expiresIn(share.expiresAt, now)} />
          )}
          {live && size ? <Field label="Size" value={formatSize(size)} /> : null}
          {live && share.fetchedAt ? (
            <Field label="Fetched by you" value={formatDateTime(share.fetchedAt)} />
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="type-small text-text-tertiary">{label}</p>
      <p className={`${mono ? 'type-mono' : 'type-body'} break-words text-text-primary`}>{value}</p>
    </div>
  );
}
