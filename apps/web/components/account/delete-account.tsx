'use client';

import { useId, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Delete account card (Figma 4.4) and its dialog (4.4a). The dialog only enables Delete once
 * DELETE is typed; the server checks the same word again.
 */
export function DeleteAccount({ sentCount, toolCount }: { sentCount: number; toolCount: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    dialog.current?.close();
    setTyped('');
    setError(null);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: typed }),
      });
      if (!res.ok) {
        setError("Couldn't delete your account. Try again.");
        return;
      }
      window.location.assign('/sign-in');
    } catch {
      setError('Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="delete-title"
      className="flex flex-col gap-3 rounded-lg border border-status-danger bg-bg-surface p-4 md:p-6"
    >
      <h2 id="delete-title" className="type-subtitle text-status-danger">
        Delete account
      </h2>
      <p className="type-body text-text-secondary">
        Deletes your account, every share you sent (recipients lose access straight away) and your
        connected tools. This can&apos;t be undone.
      </p>
      <Button
        variant="destructive"
        className="w-full md:w-auto md:self-start"
        onClick={() => dialog.current?.showModal()}
      >
        <Icon name="trash-on-accent" />
        Delete account
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby="delete-dialog-title"
        onClose={close}
        className="m-auto w-[calc(100%-2rem)] max-w-120 rounded-lg bg-bg-surface p-6 shadow-[0_8px_24px_#17171c29] backdrop:bg-overlay-scrim/40"
      >
        <form
          method="dialog"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed === 'DELETE') void remove();
          }}
        >
          <h2 id="delete-dialog-title" className="type-title text-text-primary">
            Delete your account?
          </h2>
          <p className="type-body text-text-secondary">
            This permanently deletes your account, the {plural(sentCount, 'share', 'shares')} you
            sent (recipients lose access straight away) and your{' '}
            {plural(toolCount, 'connected tool', 'connected tools')}. Download your data first if
            you want a copy.
          </p>
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="type-small-strong text-text-primary">
              Type DELETE to confirm
            </label>
            <input
              id={inputId}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="type-body w-full rounded-md border border-border-strong bg-bg-surface px-3 py-2 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default"
            />
          </div>
          {error ? (
            <p role="alert" className="type-small text-status-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={typed !== 'DELETE' || busy}>
              {busy ? 'Deleting...' : 'Delete account'}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
