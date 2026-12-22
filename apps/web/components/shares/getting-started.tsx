import Link from 'next/link';
import { buttonClasses } from '@/components/button';
import { Icon } from '@/components/icon';

const STEPS = [
  {
    title: 'Connect your AI tool',
    body: 'Add context-bridge as a connector and choose what the tool may do: share, read, revoke.',
  },
  {
    title: 'Ask your AI to share',
    body: 'It shows you the package, recipients and expiry, and waits for your yes.',
  },
  {
    title: 'They fetch it in their AI',
    body: 'Recipients get an email notice (never the content) and load it in their own AI.',
  },
];

/**
 * Dashboard empty state (Figma 1.2): shown on Shares while the user has no shares and no
 * connected tools.
 */
export function GettingStarted({ email }: { email: string }) {
  return (
    <>
      <section className="flex flex-col items-center gap-4 rounded-lg border border-border-default bg-bg-surface p-6 text-center xl:py-12">
        <span className="rounded-full bg-accent-subtle p-3">
          <Icon name="tools" />
        </span>
        <h2 className="type-title text-text-primary">Connect an AI tool to start sharing</h2>
        <p className="type-body max-w-82 text-text-secondary md:max-w-120">
          context-bridge works inside your AI. Connect Claude, ChatGPT, Gemini or Cursor, then ask
          it to share context with someone.
        </p>
        <Link href="/tools/connect" className={`${buttonClasses('primary')} w-full md:w-auto`}>
          Connect an AI tool
        </Link>
        <p className="type-small text-text-tertiary">
          Shares sent to {email} will appear here too.
        </p>
      </section>
      <section aria-labelledby="how-it-works" className="flex flex-col gap-3">
        <h2 id="how-it-works" className="type-subtitle text-text-primary">
          How it works
        </h2>
        <ol className="grid gap-3 xl:grid-cols-3">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="flex flex-col items-start gap-2 rounded-lg border border-border-default bg-bg-surface p-4"
            >
              <span
                aria-hidden
                className="type-small-strong rounded-full bg-accent-subtle px-2 py-0.5 text-accent-text"
              >
                {i + 1}
              </span>
              <h3 className="type-body-strong text-text-primary">{s.title}</h3>
              <p className="type-small text-text-secondary">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
