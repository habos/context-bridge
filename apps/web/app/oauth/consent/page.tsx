/**
 * PLACEHOLDER consent screen so the OAuth flow works end to end. The frontend role replaces the
 * markup with Figma 1.4 and 1.4a (issue #6); keep the data contract:
 * - `loadConsentRequest` validates the query string and returns the client and requested scopes,
 * - always show `redirect` (where the code goes); when `client.verified` is false, label the
 *   client name as unverified, because a registering app can call itself anything,
 * - the form POSTs `hiddenFields`, `decision=allow|deny` and one `granted_scope` per ticked box
 *   to `action` (/oauth/authorize).
 */
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getOAuth } from '@/lib/oauth-server';
import { loadConsentRequest, SIGN_IN_PATH } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(v) ? v : v === undefined ? [] : [v]) query.append(k, item);
  }
  const deps = getOAuth();
  const userId = await deps.getUserId(
    new Request(deps.config.issuer, { headers: await headers() }),
  );
  if (!userId) {
    redirect(`${SIGN_IN_PATH}?callbackURL=${encodeURIComponent(`/oauth/consent?${query}`)}`);
  }

  const consent = await loadConsentRequest(deps, query);
  if (!consent.ok) {
    return (
      <main className="mx-auto max-w-xl px-4 py-6">
        <h1 className="type-heading">Can&apos;t connect this AI tool</h1>
        <p className="type-body text-text-secondary">{consent.message}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-6">
      <h1 className="type-heading">
        Allow {consent.client.name}
        {consent.client.verified ? ` (${consent.client.host})` : ' (unverified name)'} to use
        context-bridge?
      </h1>
      <p className="type-body text-text-secondary">
        {consent.redirect.kind === 'website'
          ? `You will be sent back to ${consent.redirect.host}. Only allow this if you started connecting an AI tool there.`
          : 'You will be sent back to an app on this device.'}
      </p>
      <form method="post" action={consent.action} className="flex flex-col gap-3">
        {Object.entries(consent.hiddenFields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {consent.requestedScopes.map((s) => (
          <label key={s} className="flex items-center gap-2">
            <input type="checkbox" name="granted_scope" value={s} defaultChecked />
            {s}
          </label>
        ))}
        <div className="flex gap-2">
          <button type="submit" name="decision" value="allow">
            Allow
          </button>
          <button type="submit" name="decision" value="deny">
            Cancel
          </button>
        </div>
      </form>
    </main>
  );
}
