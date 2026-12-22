/**
 * Frames 1.4 OAuth consent, 1.4a nothing selected, 1.4b unverified tool and 1.4c request invalid
 * (Screens v4.8).
 * Data contract from the authorization server (lib/oauth, issue #4 and PR #21):
 * - `loadConsentRequest` validates the query string and returns the client and requested scopes,
 * - the return line follows `redirect.kind`; the "Unverified name" badge and warning banner
 *   follow `isUnverifiedClient` (`client.verified` plus the 1.4b return-host rule),
 * - the form POSTs `hiddenFields`, `decision=allow|deny` and one `granted_scope` per ticked box
 *   to `action` (/oauth/authorize).
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Avatar } from '@/components/avatar';
import { Badge } from '@/components/badge';
import { Banner } from '@/components/banner';
import { ConsentForm } from '@/components/consent/consent-form';
import { Icon } from '@/components/icon';
import { Logo } from '@/components/logo';
import { isUnverifiedClient } from '@/lib/consent/identity';
import { getOAuth } from '@/lib/oauth-server';
import { loadConsentRequest, SIGN_IN_PATH } from '@/lib/oauth';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Connect an AI tool · context-bridge' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Card({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-6 md:px-8 md:py-12">
      <div className="flex w-full flex-col gap-5 rounded-lg border border-border-default bg-bg-surface p-5 md:w-120 md:p-8">
        <Logo />
        {children}
      </div>
    </main>
  );
}

export default async function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(v) ? v : v === undefined ? [] : [v]) query.append(k, item);
  }
  const user = await getSessionUser();
  if (!user) {
    redirect(`${SIGN_IN_PATH}?callbackURL=${encodeURIComponent(`/oauth/consent?${query}`)}`);
  }
  // Read the request headers so this page is never cached or prerendered.
  await headers();

  const consent = await loadConsentRequest(getOAuth(), query);
  if (!consent.ok) {
    return (
      <Card>
        <h1 className="type-title text-text-primary">Can&apos;t connect this AI tool</h1>
        <Banner title="This connection request isn't valid" message={consent.message} />
        <p className="type-small text-text-secondary">
          Go back to your AI tool and start connecting again.
        </p>
      </Card>
    );
  }

  const { client, redirect: back } = consent;
  const name = client.name;
  const unverified = isUnverifiedClient(client, back);
  return (
    <Card>
      <h1 className="type-title text-text-primary">
        {unverified ? `“${name}”` : name} wants to access your context-bridge account
      </h1>
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-2">
          <span className="type-body-strong text-text-primary">
            {unverified ? name : `${name} (${client.host})`}
          </span>
          {unverified ? <Badge tone="warning" label="Unverified name" /> : null}
        </p>
        <p className="type-small text-text-secondary">
          {back.kind === 'website'
            ? `Will return to ${back.host}`
            : 'Will return to an app on this device'}
        </p>
      </div>
      {unverified ? (
        <Banner
          tone="warning"
          title="Check this is the tool you are connecting"
          message={`This tool named itself “${name}”, so context-bridge can’t confirm who it is. Only allow access if you started connecting it just now.`}
        />
      ) : null}
      <div className="flex items-center gap-2">
        <Avatar name={user.name} email={user.email} />
        <p className="type-small min-w-0 flex-1 text-text-secondary">Signed in as {user.email}</p>
      </div>
      <ConsentForm
        action={consent.action}
        hiddenFields={consent.hiddenFields}
        requestedScopes={consent.requestedScopes}
        toolName={name}
      >
        <div className="flex items-start gap-2">
          <Icon name="shield" />
          <p className="type-small min-w-0 flex-1 text-text-secondary">
            {name} can’t send anything until you confirm the draft, and never sees your Google
            account data.
          </p>
        </div>
      </ConsentForm>
    </Card>
  );
}
