import Link from 'next/link';
import { listConnectedTools } from '@context-bridge/db';
import { SCOPES, type Scope } from '@context-bridge/shared';
import { buttonClasses } from '@/components/button';
import { EmptyState } from '@/components/shares/list-parts';
import { ToolCard } from '@/components/tools/tool-card';
import { getDb } from '@/lib/db';
import { toolMeta, toolMonogram } from '@/lib/share-view/format';
import { requireSessionUser } from '@/lib/session';

/** Connected AI tools (Figma 4.3): each tool's scopes, Edit scopes and Disconnect. */
export default async function ToolsPage() {
  const user = await requireSessionUser();
  const now = new Date();
  const tools = await listConnectedTools(getDb(), user.id);

  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <header className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="type-heading tracking-[-0.3px] text-text-primary">Connected AI tools</h1>
          <p className="type-body text-text-secondary">
            Tools that can use context-bridge for you. Each one only has the scopes you gave it.
          </p>
        </div>
        <Link href="/tools/connect" className={`${buttonClasses('primary')} w-full md:w-auto`}>
          Connect an AI tool
        </Link>
      </header>

      {tools.length === 0 ? (
        <EmptyState icon="tools" title="No AI tools connected yet">
          Connect Claude, ChatGPT, Gemini or Cursor, then ask it to share context with someone or to
          fetch what was shared with you.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-5 md:gap-6">
          {tools.map((t) => (
            <ToolCard
              key={t.grantId}
              tool={{
                grantId: t.grantId,
                name: t.clientName,
                monogram: toolMonogram(t.clientName),
                scopes: SCOPES.filter((s): s is Scope => t.scopes.includes(s)),
                meta: toolMeta(t.connectedAt, t.lastUsedAt, now),
              }}
            />
          ))}
        </ul>
      )}

      <p className="type-small text-text-tertiary">
        Disconnecting removes a tool&apos;s access straight away. Shares it already sent stay active
        until they expire or you revoke them.
      </p>
    </div>
  );
}
