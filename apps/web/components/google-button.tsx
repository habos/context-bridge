'use client';
import { useState } from 'react';
import { authClient } from '@/lib/auth-client';

/**
 * Figma component `Button/Google` (3:152). Starts Google sign-in through Better Auth, which sends
 * the browser to Google and back to `callbackPath`; a cancelled or failed sign-in comes back to
 * the sign-in screen with `error` set (frame 1.1a).
 */
export function GoogleButton({ callbackPath }: { callbackPath: string }) {
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    const errorTo = `/sign-in?error=google&callbackURL=${encodeURIComponent(callbackPath)}`;
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: callbackPath,
      errorCallbackURL: errorTo,
    });
    if (error) window.location.assign(errorTo);
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={pending}
      aria-busy={pending}
      className="type-body-strong flex h-11 w-full items-center justify-center gap-3 rounded-md border border-border-strong bg-bg-surface px-5 py-3 text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default disabled:opacity-60"
    >
      <img src="/google-g.svg" alt="" aria-hidden width={18} height={18} />
      Continue with Google
    </button>
  );
}
