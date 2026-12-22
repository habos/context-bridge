'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { EXPIRY_QUICK_PICKS_DAYS } from '@context-bridge/shared';
import { Button } from '@/components/button';
import {
  daysAfterSharing,
  formatDate,
  maxExpiry,
  quickPickExpiry,
  quickPickLabel,
  resolveCustomDate,
  toDateInputValue,
} from '@/lib/share-view/format';

type Pick = number | 'custom';

const chip = (on: boolean) =>
  `type-small-strong rounded-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default disabled:cursor-not-allowed disabled:opacity-40 ${
    on
      ? 'border-accent-default bg-accent-subtle text-accent-text'
      : 'border-border-default bg-bg-surface text-text-primary hover:bg-bg-subtle'
  }`;

/**
 * Expiry card of a live share (Figma 4.2, error 4.2a). Quick picks count from the day it was
 * shared; a custom date ends at 23:59 UTC. The server checks every rule again.
 */
export function ExpiryEditor({
  shareId,
  sharedAt,
  expiresAt,
}: {
  shareId: string;
  sharedAt: string;
  expiresAt: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const helpId = useId();
  const now = new Date();
  const initialPick: Pick =
    EXPIRY_QUICK_PICKS_DAYS.find(
      (d) => quickPickExpiry(sharedAt, d).getTime() === new Date(expiresAt).getTime(),
    ) ?? 'custom';
  const [pick, setPick] = useState<Pick>(initialPick);
  const [date, setDate] = useState(toDateInputValue(expiresAt));
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const max = maxExpiry(sharedAt);
  const resolved =
    pick === 'custom'
      ? resolveCustomDate(date, sharedAt, now)
      : ({ ok: true, expiresAt: quickPickExpiry(sharedAt, pick) } as const);
  const error = resolved.ok ? serverError : resolved.message;
  const changed = resolved.ok && resolved.expiresAt.getTime() !== new Date(expiresAt).getTime();
  const after = daysAfterSharing(sharedAt, expiresAt);

  function choose(p: Pick) {
    setServerError(null);
    setPick(p);
    if (p !== 'custom') setDate(toDateInputValue(quickPickExpiry(sharedAt, p)));
  }

  function cancel() {
    setServerError(null);
    setPick(initialPick);
    setDate(toDateInputValue(expiresAt));
  }

  async function save() {
    if (!resolved.ok) return;
    setSaving(true);
    setServerError(null);
    try {
      const res = await fetch(`/api/shares/${shareId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresAt: resolved.expiresAt.toISOString() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setServerError(body?.message ?? "Couldn't save the new expiry. Try again.");
        return;
      }
      router.refresh();
    } catch {
      setServerError("Couldn't save the new expiry. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      className="flex flex-col gap-3 rounded-lg border border-border-default bg-bg-surface p-4 md:p-6"
    >
      <h2 id={`${inputId}-title`} className="type-subtitle text-text-primary">
        Expiry
      </h2>
      <p className="type-small text-text-secondary">
        Expires on {formatDate(expiresAt)}
        {after ? `, ${after}` : ''}. Every share expires; the latest allowed date is{' '}
        {formatDate(max)}.
      </p>
      <div role="group" aria-label="Quick picks" className="flex flex-wrap gap-2">
        {EXPIRY_QUICK_PICKS_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={pick === d}
            disabled={quickPickExpiry(sharedAt, d).getTime() <= now.getTime()}
            onClick={() => choose(d)}
            className={chip(pick === d)}
          >
            {quickPickLabel(d)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={pick === 'custom'}
          onClick={() => choose('custom')}
          className={chip(pick === 'custom')}
        >
          Custom date
        </button>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="type-small-strong text-text-primary">
          Expires on
        </label>
        <input
          id={inputId}
          type="date"
          value={date}
          min={toDateInputValue(now)}
          max={toDateInputValue(max)}
          aria-invalid={error ? true : undefined}
          aria-describedby={helpId}
          onChange={(e) => {
            setServerError(null);
            setPick('custom');
            setDate(e.target.value);
          }}
          className={`type-body w-full rounded-md border bg-bg-surface px-3 py-2 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default ${
            error ? 'border-status-danger' : 'border-border-strong'
          }`}
        />
        <p
          id={helpId}
          role={error ? 'alert' : undefined}
          className={`type-small ${error ? 'text-status-danger' : 'text-text-tertiary'}`}
        >
          {error ??
            `Any date up to ${formatDate(max)}. Recipients lose access at 23:59 UTC that day.`}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={cancel} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={save} disabled={!changed || !!error || saving}>
          {saving ? 'Saving...' : 'Save expiry'}
        </Button>
      </div>
    </section>
  );
}
