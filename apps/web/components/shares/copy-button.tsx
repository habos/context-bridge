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
  small = false,
}: {
  value: string;
  label: string;
  className?: string;
  icon?: 'copy' | 'copy-muted';
  /** Button Sm with a 16px icon, as on the sample prompt (Figma 3.2). */
  small?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={small ? 'sm' : 'md'}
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
      <Icon name={icon} size={small ? 16 : 20} />
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </Button>
  );
}
