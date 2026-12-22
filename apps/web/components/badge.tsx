const TONES = {
  neutral: 'bg-bg-subtle text-text-secondary',
  accent: 'bg-accent-subtle text-accent-text',
  success: 'bg-status-success-subtle text-status-success',
  warning: 'bg-status-warning-subtle text-status-warning',
  danger: 'bg-status-danger-subtle text-status-danger',
} as const;

export type BadgeTone = keyof typeof TONES;

/** Figma component `Badge` (3:92): status and type pills. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  return (
    <span
      className={`type-small-strong inline-flex shrink-0 items-center rounded-full px-2 py-0.5 whitespace-nowrap ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}
