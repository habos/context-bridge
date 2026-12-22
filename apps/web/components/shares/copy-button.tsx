'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';

/** Secondary button that copies a value (Figma `Copy field` button, "Copy share ID"). */
export function CopyButton({
  value,
  label,
  className = '',
  icon = 'copy',
}: {
  value: string;
  label: string;
  className?: string;
  icon?: 'copy' | 'copy-muted';
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      <Icon name={icon} />
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </Button>
  );
}
