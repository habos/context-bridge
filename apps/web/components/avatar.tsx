/** Figma component `Avatar` (4:17): initials on the accent tint. */
export function initialsOf(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length >= 2
      ? `${words[0]![0]}${words[words.length - 1]![0]}`
      : (words[0] ?? email).slice(0, 2);
  return letters.toUpperCase();
}

export function Avatar({ name, email }: { name: string; email: string }) {
  return (
    <span
      aria-hidden
      className="type-small-strong flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text"
    >
      {initialsOf(name, email)}
    </span>
  );
}
