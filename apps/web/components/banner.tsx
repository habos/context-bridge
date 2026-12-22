import { Icon } from './icon';

const TONES = {
  danger: { bg: 'bg-status-danger-subtle', title: 'text-status-danger', icon: 'alert-circle' },
  warning: { bg: 'bg-status-warning-subtle', title: 'text-status-warning', icon: 'clock-warning' },
} as const;

/** Figma component `Banner` (4:96 Danger, 4:88 Warning). */
export function Banner({
  title,
  message,
  tone = 'danger',
}: {
  title: string;
  message?: string;
  tone?: keyof typeof TONES;
}) {
  const t = TONES[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex w-full items-start gap-3 rounded-md px-4 py-3 ${t.bg}`}
    >
      <Icon name={t.icon} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={`type-body-strong ${t.title}`}>{title}</p>
        {message ? <p className="type-body text-text-secondary">{message}</p> : null}
      </div>
    </div>
  );
}
