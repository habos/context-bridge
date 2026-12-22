import type { ButtonHTMLAttributes } from 'react';

const VARIANTS = {
  primary: 'bg-accent-default text-text-on-accent hover:bg-accent-hover',
  secondary: 'border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-subtle',
  destructive: 'bg-status-danger text-text-on-accent hover:bg-status-danger-hover',
  ghost: 'text-text-primary hover:bg-bg-subtle',
} as const;

const SIZES = {
  md: 'type-body-strong px-4 py-2',
  sm: 'type-small-strong px-3 py-1',
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

/** Class names for Figma component `Button` (3:146), for links styled as buttons too. */
export function buttonClasses(
  variant: ButtonVariant = 'secondary',
  size: keyof typeof SIZES = 'md',
) {
  return `inline-flex items-center justify-center gap-2 rounded-md whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]}`;
}

/** Figma component `Button` (3:146). Primary: one main action per view. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
}) {
  return (
    <button type={type} className={`${buttonClasses(variant, size)} ${className}`} {...rest} />
  );
}
