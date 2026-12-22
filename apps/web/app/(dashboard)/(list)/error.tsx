'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import {
  PAGE_PADDING,
  SharesHeader,
  ShareSearch,
  ShareStats,
  ShareTabs,
} from '@/components/shares/list-parts';

/**
 * Figma 4.1b: the list failed to load. Nothing about the error is shown or reported here; the
 * server already logged it without any share content.
 */
export default function SharesError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The list is a server component: fetch it again, then clear the error boundary.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div className={`flex flex-col gap-5 md:gap-6 ${PAGE_PADDING}`}>
      <SharesHeader search={<ShareSearch />} />
      <div className="flex flex-col items-start gap-3">
        <Banner
          title="Couldn't load your shares"
          message="Check your connection and try again. Your shares are safe."
        />
        <Button onClick={retry} disabled={pending}>
          <Icon name="refresh" />
          Retry
        </Button>
      </div>
      <ShareStats v={{ sent: '—', received: '—', expiring: '—' }} />
      <ShareTabs />
    </div>
  );
}
