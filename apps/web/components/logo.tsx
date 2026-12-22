/** Figma component `Logo` (4:19): the mark plus the word mark. */
export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <img src="/logo-mark.svg" alt="" aria-hidden width={28} height={28} className="shrink-0" />
      <span className="type-subtitle whitespace-nowrap text-text-primary">context-bridge</span>
    </span>
  );
}
