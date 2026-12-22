import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Banner } from '@/components/banner';
import { GoogleButton } from '@/components/google-button';
import { Logo } from '@/components/logo';
import { inviteShareId, safeCallbackPath } from '@/lib/navigation/callback';
import { getSessionUser } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in · context-bridge' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Frames 1.1 Sign in, 1.1a Sign in error and 1.1b Sign in from share invite (Screens v4.6).
 * 1.1b shows only the share ID that is already in the email link: nothing about a share is
 * looked up for a visitor who is not signed in.
 */
export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const callbackPath = safeCallbackPath(params.callbackURL);
  if (await getSessionUser()) redirect(callbackPath);

  const failed = params.error !== undefined;
  const shareId = inviteShareId(callbackPath);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-4 py-8 md:gap-6 md:px-8 md:py-12">
      <div className="flex w-full flex-col gap-5 rounded-lg border border-border-default bg-bg-surface p-6 md:w-105 md:p-8">
        <Logo />
        <div className="flex flex-col gap-2">
          <h1 className="type-heading tracking-[-0.3px] text-text-primary">
            {shareId ? 'Sign in to open your share' : 'Sign in to context-bridge'}
          </h1>
          <p className="type-body text-text-secondary">
            {shareId
              ? 'Sign in with Google using the email address the share was sent to. Its content only ever loads in your AI, or as a download you choose.'
              : "Share a package of context with another person's AI, on purpose. Nothing is saved or shared unless you ask."}
          </p>
        </div>
        {shareId ? (
          <p className="flex w-full items-center gap-2 rounded-md bg-bg-subtle p-4">
            <span className="type-body-strong text-text-primary">Share ID</span>
            <span className="type-mono text-text-primary">{shareId}</span>
          </p>
        ) : null}
        {failed ? (
          <Banner
            title="Sign-in didn't finish"
            message="Google sign-in was cancelled or timed out. Nothing was saved. Try again."
          />
        ) : null}
        <GoogleButton callbackPath={callbackPath} />
        <p className="type-small text-text-tertiary">
          {shareId
            ? "Use the Google account for the address the share was sent to, so it's matched to you. We only use Google to sign you in."
            : 'We only use your Google account to sign you in and to match shares sent to your email address.'}
        </p>
      </div>
      <ul aria-label="About context-bridge" className="type-small flex gap-4 text-text-tertiary">
        <li>Privacy</li>
        <li>Terms</li>
        <li>How sharing works</li>
      </ul>
    </main>
  );
}
