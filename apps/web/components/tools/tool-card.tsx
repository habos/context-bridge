'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SCOPES, type Scope } from '@context-bridge/shared';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Checkbox } from '@/components/checkbox';
import { Icon } from '@/components/icon';

/** Scope copy for Edit scopes (Figma 4.3). */
const SCOPE_COPY: Record<Scope, { label: string; description: string }> = {
  share: {
    label: 'Share context',
    description: 'Send packages you confirm to people you name. Scope: share',
  },
  read: {
    label: 'Read shared context',
    description: 'Find and load context shared with you. Scope: read',
  },
  revoke: { label: 'Revoke shares', description: 'Revoke shares you sent. Scope: revoke' },
};

export interface ToolView {
  grantId: string;
  name: string;
  monogram: string;
  scopes: Scope[];
  /** "Connected 2 Dec 2026 · last used today, 14:32" */
  meta: string;
}

/**
 * One connected tool (Figma 4.3): identity, scopes, Edit scopes (inline panel) and Disconnect.
 * Scope edits apply at once; the tool doesn't reconnect.
 */
export function ToolCard({ tool }: { tool: ToolView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Scope[]>(tool.scopes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(method: 'PATCH' | 'DELETE', body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/account/tools/${tool.grantId}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        setError(
          method === 'PATCH'
            ? "Couldn't save the scopes. Try again."
            : `Couldn't disconnect ${tool.name}. Try again.`,
        );
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError('Check your connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const unchanged =
    picked.length === tool.scopes.length && picked.every((s) => tool.scopes.includes(s));

  return (
    <li className="flex flex-col gap-4 rounded-lg border border-border-default bg-bg-surface p-4 md:p-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            aria-hidden
            className="type-body-strong flex h-9 min-w-9 shrink-0 items-center justify-center rounded-md bg-bg-subtle px-2.5 text-text-primary"
          >
            {tool.monogram}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="type-body-strong truncate text-text-primary">{tool.name}</h2>
            <p className="type-small text-text-secondary">{tool.meta}</p>
          </div>
        </div>
        {editing ? null : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="type-small text-text-tertiary">Scopes</span>
              {tool.scopes.map((s) => (
                <Badge key={s} label={s} tone="accent" />
              ))}
            </div>
            <div className="flex gap-2 md:justify-start xl:gap-4">
              <Button
                size="sm"
                className="flex-1 md:flex-none"
                onClick={() => setEditing(true)}
                disabled={busy}
              >
                <Icon name="pencil" size={16} />
                Edit scopes
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="flex-1 text-text-secondary md:flex-none"
                onClick={() => call('DELETE')}
                disabled={busy}
              >
                <Icon name="x-muted" size={16} />
                {busy ? 'Disconnecting...' : 'Disconnect'}
              </Button>
            </div>
          </>
        )}
      </div>

      {error ? (
        <p role="alert" className="type-small text-status-danger">
          {error}
        </p>
      ) : null}

      {editing ? (
        <fieldset className="flex flex-col gap-4 rounded-md bg-bg-subtle p-4">
          <legend className="type-body-strong float-left mb-4 w-full text-text-primary">
            Edit scopes for {tool.name}
          </legend>
          <div className="flex flex-col gap-4 xl:grid xl:grid-cols-3 xl:gap-6">
            {SCOPES.map((s) => (
              <Checkbox
                key={s}
                {...SCOPE_COPY[s]}
                checked={picked.includes(s)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, s] : p.filter((x) => x !== s)))
                }
              />
            ))}
          </div>
          <p
            className={`type-small ${picked.length === 0 ? 'text-status-danger' : 'text-text-secondary'}`}
            role={picked.length === 0 ? 'alert' : undefined}
          >
            Pick at least one. Changes apply right away, and {tool.name} doesn’t need to reconnect.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setPicked(tool.scopes);
                setEditing(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy || picked.length === 0 || unchanged}
              onClick={async () => {
                const order = SCOPES.filter((s) => picked.includes(s));
                if (await call('PATCH', { scopes: order })) setEditing(false);
              }}
            >
              {busy ? 'Saving...' : 'Save scopes'}
            </Button>
          </div>
        </fieldset>
      ) : null}
    </li>
  );
}
