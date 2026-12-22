'use client';
import { useState } from 'react';
import type { Scope } from '@context-bridge/shared';
import { Button } from '../button';
import { Checkbox } from '../checkbox';

/** Copy for each scope, from frames 1.4 and 1.4a. */
const SCOPE_COPY: Record<Scope, { label: string; description: string }> = {
  share: {
    label: 'Share context',
    description: 'Send packages to people you name, only after you confirm each one. Scope: share',
  },
  read: {
    label: 'Read shared context',
    description: 'Find and load context shared with you, and list your own shares. Scope: read',
  },
  revoke: { label: 'Revoke shares', description: 'Revoke shares you sent. Scope: revoke' },
};

/** Ticked when the screen opens, as in frame 1.4: share and read yes, revoke no. */
const DEFAULT_ON: readonly Scope[] = ['share', 'read'];

/**
 * The form part of frames 1.4 and 1.4a. Posts the original request as hidden fields, one
 * `granted_scope` per ticked box and `decision=allow|deny` to the authorization server.
 * With nothing ticked, Allow is disabled and the 1.4a message shows; Deny always works.
 */
export function ConsentForm({
  action,
  hiddenFields,
  requestedScopes,
  toolName,
  children,
}: {
  action: string;
  hiddenFields: Record<string, string>;
  requestedScopes: readonly Scope[];
  toolName: string;
  children?: React.ReactNode;
}) {
  const [picked, setPicked] = useState<Set<Scope>>(() => {
    const on = requestedScopes.filter((s) => DEFAULT_ON.includes(s));
    // A tool that asks only for revoke starts with it ticked rather than in the 1.4a state.
    return new Set(on.length > 0 ? on : requestedScopes);
  });
  const nothing = picked.size === 0;

  function toggle(scope: Scope, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(scope);
      else next.delete(scope);
      return next;
    });
  }

  return (
    <form method="post" action={action} className="flex w-full flex-col gap-5">
      {Object.entries(hiddenFields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <fieldset className="flex w-full flex-col gap-3" aria-describedby="scopes-hint">
        <legend className="contents">
          <span className="flex flex-col gap-0.5">
            <span className="type-body-strong text-text-primary">
              Choose what {toolName} can do
            </span>
            <span id="scopes-hint" className="type-small text-text-secondary">
              Pick at least one. You can change this any time in Connected AI tools.
            </span>
          </span>
        </legend>
        <div className="flex w-full flex-col gap-4 rounded-md bg-bg-subtle p-4">
          {requestedScopes.map((scope) => (
            <Checkbox
              key={scope}
              name="granted_scope"
              value={scope}
              checked={picked.has(scope)}
              onChange={(e) => toggle(scope, e.currentTarget.checked)}
              {...SCOPE_COPY[scope]}
            />
          ))}
        </div>
        {nothing ? (
          <p role="alert" className="type-small text-status-danger">
            Pick at least one permission, or choose Deny.
          </p>
        ) : null}
      </fieldset>
      {children}
      <div className="flex w-full gap-3">
        <Button type="submit" name="decision" value="deny" variant="secondary" className="flex-1">
          Deny
        </Button>
        <Button
          type="submit"
          name="decision"
          value="allow"
          variant="primary"
          className="flex-1"
          disabled={nothing}
        >
          Allow access
        </Button>
      </div>
    </form>
  );
}
