import { normalizeShareId } from '@context-bridge/shared';
import { notFound } from 'next/navigation';

/**
 * Target of the email notice link. Placeholder until issue #13 builds frames 3.2, 3.3 and 3.3a;
 * for now it proves the signed-out path through sign-in (1.1b) and back.
 */
export default async function ReceivedSharePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const shareId = normalizeShareId((await params).shareId);
  if (!shareId) notFound();
  return (
    <div className="flex flex-col gap-1 px-4 py-6 md:px-8 md:py-8 xl:px-12 xl:py-10">
      <h1 className="type-heading tracking-[-0.3px] text-text-primary">Received share</h1>
      <p className="type-mono text-text-secondary">{shareId}</p>
    </div>
  );
}
