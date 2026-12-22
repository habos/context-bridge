'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { revokeAudience } from '@/lib/share-view/format';

/**
 * Revoke card (Figma 4.2) and its inline confirmation (4.2b). Revoking cannot be undone, so the
 * first press only asks.
 */
export function RevokeCard({
  shareId,
  recipientCount,
}: {
  shareId: string;
  recipientCount: number;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const who = revokeAudience(recipientCount);

  useEffect(() => {
    if (confirming) title.current?.focus();
  }, [confirming]);

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/shares/${shareId}/revoke`, { method: 'POST' });
      if (!res.ok) {
        setError("Couldn't revoke the share. Try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("Couldn't revoke the share. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="revoke-title"
      className="flex flex-col gap-3 rounded-lg border border-status-danger bg-bg-surface p-4 md:p-6"
    >
      <h2
        id="revoke-title"
        ref={title}
        tabIndex={-1}
        className="type-subtitle text-status-danger outline-none"
      >
        {confirming ? 'Revoke this share?' : 'Revoke share'}
      </h2>
      <p className="type-small text-text-secondary">
        {confirming
          ? `${who} lose${recipientCount === 1 ? 's' : ''} access straight away. This can’t be undone.`
          : `${who} lose${recipientCount === 1 ? 's' : ''} access straight away and their AI can no longer fetch it. Copies already loaded into a chat are outside our control.`}
      </p>
      {error ? (
        <p role="alert" className="type-small text-status-danger">
          {error}
        </p>
      ) : null}
      {confirming ? (
        <div className="flex gap-2 md:justify-start">
          <Button
            variant="ghost"
            className="flex-1 md:flex-none"
            onClick={() => setConfirming(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            className="flex-1 md:flex-none"
            onClick={revoke}
            disabled={busy}
          >
            <Icon name="trash-on-accent" />
            {busy ? 'Revoking...' : 'Yes, revoke'}
          </Button>
        </div>
      ) : (
        <Button
          variant="destructive"
          className="w-full md:w-auto md:self-start"
          onClick={() => setConfirming(true)}
        >
          <Icon name="trash-on-accent" />
          Revoke share
        </Button>
      )}
    </section>
  );
}
