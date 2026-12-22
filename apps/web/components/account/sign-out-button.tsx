'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { authClient } from '@/lib/auth-client';

/** Sign out (Figma 4.4), then back to sign-in. */
export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      className="w-full md:w-auto"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await authClient.signOut().catch(() => undefined);
        router.replace('/sign-in');
        router.refresh();
      }}
    >
      {busy ? 'Signing out...' : 'Sign out'}
    </Button>
  );
}
