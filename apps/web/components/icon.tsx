/**
 * Icons from the Figma Foundations page, downloaded unchanged into `public/icons`. Each SVG keeps
 * the colour it has in the design, so pick the file that matches the frame.
 */
export type IconName =
  | 'account'
  | 'alert-circle'
  | 'arrow-up-down'
  | 'chevron-down'
  | 'check'
  | 'chevron-right'
  | 'clock-warning'
  | 'copy'
  | 'inbox'
  | 'search'
  | 'shield'
  | 'tools';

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
