/**
 * Icons from the Figma Foundations page, downloaded unchanged into `public/icons`. Each SVG keeps
 * the colour it has in the design, so pick the file that matches the frame.
 */
export type IconName =
  | 'account'
  | 'alert-circle'
  | 'alert-circle-muted'
  | 'arrow-up-down'
  | 'chevron-down'
  | 'check'
  | 'check-accent'
  | 'check-accent-default'
  | 'check-muted'
  | 'chevron-right'
  | 'chevron-right-muted'
  | 'clock'
  | 'clock-warning'
  | 'copy'
  | 'copy-muted'
  | 'download'
  | 'download-on-accent'
  | 'inbox'
  | 'mail'
  | 'pencil'
  | 'refresh'
  | 'search'
  | 'send'
  | 'shield'
  | 'tools'
  | 'trash-on-accent'
  | 'x-muted';

export function Icon({ name, size = 20 }: { name: IconName; size?: 14 | 16 | 20 }) {
  return (
    // Decorative: every icon sits next to text that names the action.
    <img
      src={`/icons/${name}.svg`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className="shrink-0"
    />
  );
}
