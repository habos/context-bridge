import { getViewer, listConnectedTools, listShares } from '@context-bridge/db';
import { DeleteAccount } from '@/components/account/delete-account';
import { SignOutButton } from '@/components/account/sign-out-button';
import { Avatar } from '@/components/avatar';
import { buttonClasses } from '@/components/button';
import { Icon } from '@/components/icon';
import { getDb } from '@/lib/db';
import { toDateInputValue } from '@/lib/share-view/format';
import { requireSessionUser } from '@/lib/session';

/** Account settings (Figma 4.4, delete dialog 4.4a): profile, sign out, export, delete. */
export default async function AccountPage() {
  const user = await requireSessionUser();
  const db = getDb();
  const viewer = await getViewer(db, user.id);
  const [sent, tools] = await Promise.all([
    viewer
      ? listShares(db, viewer, { direction: 'sent', status: 'all', sort: 'newest', limit: 1 })
      : null,
    listConnectedTools(db, user.id),
  ]);
  const exportName = `context-bridge-export-${toDateInputValue(new Date())}.zip`;

  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-8 xl:max-w-200 xl:px-12 xl:py-10">
      <header className="flex flex-col gap-1">
        <h1 className="type-heading tracking-[-0.3px] text-text-primary">Account settings</h1>
        <p className="type-body text-text-secondary">Your profile, your data and your account.</p>
      </header>

      <section
        aria-label="Profile"
        className="flex flex-col gap-4 rounded-lg border border-border-default bg-bg-surface p-4 md:flex-row md:items-center md:p-6"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Avatar name={user.name} email={user.email} />
          <div className="flex min-w-0 flex-col">
            <p className="type-body-strong truncate text-text-primary">{user.name || user.email}</p>
            <p className="type-small text-text-secondary">{user.email} · signed in with Google</p>
          </div>
        </div>
        <SignOutButton />
      </section>

      <section
        aria-labelledby="export-title"
        className="flex flex-col gap-3 rounded-lg border border-border-default bg-bg-surface p-4 md:p-6"
      >
        <h2 id="export-title" className="type-subtitle text-text-primary">
          Export your data
        </h2>
        <p className="type-body text-text-secondary">
          Download a zip of every share you sent and received, as markdown plus JSON metadata.
          Revoked or expired shares you received come as metadata only, and exporting a live
          received share marks it as fetched for its sender. It downloads straight away and is never
          emailed.
        </p>
        <a
          href="/api/account/export"
          download={exportName}
          className={`${buttonClasses('secondary')} w-full md:w-auto md:self-start`}
        >
          <Icon name="download" />
          Download zip
        </a>
        <p className="type-small text-text-tertiary">{exportName}</p>
      </section>

      <DeleteAccount sentCount={sent?.counts.all ?? 0} toolCount={tools.length} />
    </div>
  );
}
