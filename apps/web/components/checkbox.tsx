import type { InputHTMLAttributes } from 'react';

/**
 * Figma component `Checkbox` (13:1084): a 20 px box (radius sm) with a label and optional
 * description. A native checkbox drives it, so forms, keyboard and screen readers just work.
 */
export function Checkbox({
  label,
  description,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string; description?: string }) {
  return (
    <label className="flex w-full cursor-pointer items-start gap-3">
      <span className="relative flex size-5 shrink-0">
        <input
          type="checkbox"
          className="peer size-5 cursor-pointer appearance-none rounded-sm border-[1.5px] border-border-strong bg-bg-surface checked:border-0 checked:bg-accent-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default"
          {...input}
        />
        <img
          src="/icons/check.svg"
          alt=""
          aria-hidden
          width={14}
          height={14}
          className="pointer-events-none absolute top-[3px] left-[3px] hidden peer-checked:block"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body-strong text-text-primary">{label}</span>
        {description ? <span className="type-small text-text-secondary">{description}</span> : null}
      </span>
    </label>
  );
}
