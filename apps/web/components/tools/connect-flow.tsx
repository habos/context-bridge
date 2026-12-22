'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/button';
import { Icon } from '@/components/icon';
import { CopyButton } from '@/components/shares/copy-button';
import { hasNewGrant, type ConnectTool, type ConnectToolId } from '@/lib/tools/connect-steps';

const CARD = 'flex flex-col rounded-lg border border-border-default bg-bg-surface p-4 xl:p-5';

/** Polls the user's grants until a new one appears, then opens Connected AI tools. */
function useWaitForNewGrant(knownGrantIds: string[]) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    async function check() {
      try {
        const res = await fetch('/api/account/tools', { cache: 'no-store' });
        if (res.ok) {
          const body = (await res.json()) as { tools: { grantId: string }[] };
          if (
            hasNewGrant(
              knownGrantIds,
              body.tools.map((t) => t.grantId),
            )
          ) {
            router.push('/tools');
            return;
          }
        }
      } catch {
        // Offline for a moment: try again on the next tick.
      }
      if (stopped) return;
      // Every 3 s for the first 2 minutes, then every 15 s.
      timer = setTimeout(check, Date.now() - started < 120_000 ? 3_000 : 15_000);
    }
    timer = setTimeout(check, 3_000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [knownGrantIds, router]);
}

/**
 * Connect an AI tool (Figma 1.3, per-tool steps 1.3b): pick a tool, copy the server URL, follow
 * that tool's steps. The page waits for the new connection and then opens Connected AI tools.
 */
export function ConnectFlow({
  tools,
  initial,
  serverUrl,
  knownGrantIds,
}: {
  tools: ConnectTool[];
  initial: ConnectToolId;
  serverUrl: string;
  knownGrantIds: string[];
}) {
  const [selected, setSelected] = useState<ConnectToolId>(initial);
  const tool = tools.find((t) => t.id === selected) ?? tools[0]!;
  useWaitForNewGrant(knownGrantIds);

  return (
    <>
      <fieldset className={`${CARD} gap-4`}>
        <legend className="float-left type-subtitle text-text-primary">
          1. Choose your AI tool
        </legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {tools.map((t) => {
            const on = t.id === selected;
            return (
              <label
                key={t.id}
                className={`flex cursor-pointer flex-col gap-3 rounded-lg p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-default ${
                  on
                    ? 'border-2 border-accent-default bg-accent-subtle'
                    : 'border border-border-default bg-bg-surface hover:bg-bg-subtle'
                }`}
              >
                <input
                  type="radio"
                  name="tool"
                  value={t.id}
                  checked={on}
                  onChange={() => setSelected(t.id)}
                  className="sr-only"
                />
                <span className="flex items-center justify-between">
                  <span
                    aria-hidden
                    className={`type-title flex size-10 items-center justify-center rounded-md text-text-primary ${
                      on ? 'bg-bg-surface' : 'bg-bg-subtle'
                    }`}
                  >
                    {t.monogram}
                  </span>
                  {on ? <Icon name="check-accent-default" /> : null}
                </span>
                <span className="type-body-strong text-text-primary">{t.name}</span>
                <span className="type-small text-text-secondary">{t.description}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <section aria-labelledby="server-url" className={`${CARD} gap-3`}>
        <h2 id="server-url" className="type-subtitle text-text-primary">
          2. Copy the server URL
        </h2>
        <div className="flex items-center gap-2">
          <code className="type-mono min-w-0 flex-1 truncate rounded-md border border-border-default bg-bg-subtle px-3 py-2 text-[13px] text-text-primary">
            {serverUrl}
          </code>
          <CopyButton value={serverUrl} label="Copy" className="shrink-0" />
        </div>
      </section>

      <section aria-labelledby="tool-steps" className={`${CARD} gap-4`}>
        <h2 id="tool-steps" className="type-subtitle text-text-primary">
          3. Add it in {tool.name}
        </h2>
        <ol className="flex flex-col gap-3">
          {tool.steps.map((s, i) => (
            <li key={s.text} className="flex items-start gap-3">
              <span
                aria-hidden
                className="type-small-strong shrink-0 rounded-full bg-accent-subtle px-2 py-0.5 text-accent-text"
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p className="type-body text-text-primary">{s.text}</p>
                {s.code ? (
                  <pre className="type-mono overflow-x-auto rounded-md bg-bg-subtle p-3 text-text-primary whitespace-pre-wrap break-all">
                    <code>{s.code}</code>
                  </pre>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        {tool.note ? (
          <p className="type-small flex items-start gap-2 rounded-md bg-bg-subtle p-3 text-text-secondary">
            <Icon name="alert-circle-muted" />
            <span className="min-w-0 flex-1">{tool.note}</span>
          </p>
        ) : null}
        <div
          role="status"
          className="type-small flex items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 text-text-secondary"
        >
          <Icon name="clock" />
          <span className="min-w-0 flex-1">Waiting for {tool.name} to connect…</span>
          <Link href="/tools" className={`${buttonClasses('ghost', 'sm')} text-text-secondary`}>
            Cancel
          </Link>
        </div>
      </section>
    </>
  );
}
