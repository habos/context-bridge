import Link from 'next/link';
import { listConnectedTools } from '@context-bridge/db';
import { ConnectFlow } from '@/components/tools/connect-flow';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { requireSessionUser } from '@/lib/session';
import { connectTools, parseConnectTool } from '@/lib/tools/connect-steps';

/** Connect an AI tool (Figma 1.3, steps per tool 1.3b). `?tool=` preselects a tool. */
export default async function ConnectToolPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireSessionUser();
  const [params, existing] = await Promise.all([
    searchParams,
    listConnectedTools(getDb(), user.id),
  ]);
  const serverUrl = env().MCP_RESOURCE_URL;

  return (
    <div className="flex flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <header className="flex flex-col gap-1">
        <nav aria-label="Breadcrumb" className="type-small text-text-tertiary">
          <Link href="/tools" className="hover:underline">
            Connected AI tools
          </Link>{' '}
          / Connect
        </nav>
        <h1 className="type-heading tracking-[-0.3px] text-text-primary">Connect an AI tool</h1>
        <p className="type-body text-text-secondary">
          Add context-bridge to your AI as a remote MCP server. You choose what it may do when you
          sign in, and it only shares after you confirm each package.
        </p>
      </header>
      <ConnectFlow
        tools={connectTools(serverUrl)}
        initial={parseConnectTool(params.tool)}
        serverUrl={serverUrl}
        knownGrantIds={existing.map((t) => t.grantId)}
      />
    </div>
  );
}
