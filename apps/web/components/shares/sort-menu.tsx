'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { SortOption } from '@context-bridge/shared';
import { Icon } from '@/components/icon';
import { SORT_LABELS } from '@/lib/share-view/format';

/** Menu items of the sheet or dropdown that is showing; the other one is display:none. */
function visibleItems(root: HTMLElement | null): HTMLElement[] {
  return [...(root?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])].filter(
    (el) => el.offsetParent !== null,
  );
}

/** Arrow keys, Home and End move between options, as a menu should. */
function onMenuKey(e: ReactKeyboardEvent<HTMLElement>) {
  const items = visibleItems(e.currentTarget);
  const i = items.indexOf(document.activeElement as HTMLElement);
  const to =
    e.key === 'ArrowDown'
      ? (i + 1) % items.length
      : e.key === 'ArrowUp'
        ? (i - 1 + items.length) % items.length
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : -1;
  if (to < 0 || items.length === 0) return;
  e.preventDefault();
  items[to]!.focus();
}

export interface SortChoice {
  sort: SortOption;
  href: string;
}

/**
 * Figma `Sort select` (28:4226) and the 4.1f options. 360: compact trigger ("Newest") that opens
 * a bottom sheet. 768 and up: "Sort: Newest" that opens a dropdown under it. Options are links,
 * so the sort lives in the URL.
 */
export function SortMenu({ current, choices }: { current: SortOption; choices: SortChoice[] }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    // Focus the selected option in whichever menu is showing (sheet or dropdown).
    visibleItems(wrap.current)
      .find((el) => el.getAttribute('aria-checked') === 'true')
      ?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const options = (rowClass: string) =>
    choices.map((c) => {
      const on = c.sort === current;
      return (
        <Link
          key={c.sort}
          href={c.href}
          role="menuitemradio"
          aria-checked={on}
          onClick={() => setOpen(false)}
          className={`${rowClass} type-body flex items-center gap-3 rounded-md px-3 focus-visible:outline-2 focus-visible:outline-accent-default ${
            on ? 'bg-accent-subtle text-accent-text' : 'text-text-primary hover:bg-bg-subtle'
          }`}
        >
          <span className="flex-1">{SORT_LABELS[c.sort]}</span>
          {on ? <Icon name="check-accent" /> : null}
        </Link>
      );
    });

  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="type-small-strong flex items-center gap-1 rounded-md border border-border-default bg-bg-surface py-2 pr-2 pl-3 text-text-primary hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-default"
      >
        <Icon name="arrow-up-down" size={16} />
        <span>
          <span className="sr-only md:not-sr-only">Sort: </span>
          {SORT_LABELS[current]}
        </span>
        <Icon name="chevron-down" size={16} />
      </button>

      {open ? (
        <>
          {/* 360: bottom sheet over a scrim. */}
          <div className="fixed inset-0 z-30 flex flex-col justify-end md:hidden">
            <button
              type="button"
              aria-label="Close sort options"
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-overlay-scrim/40"
            />
            <div
              id={menuId}
              role="menu"
              aria-label="Sort by"
              onKeyDown={onMenuKey}
              className="relative flex flex-col gap-1 rounded-t-lg bg-bg-surface px-4 pt-2 pb-6"
            >
              <span aria-hidden className="mx-auto mb-2 h-1 w-9 rounded-full bg-border-strong" />
              <p className="type-subtitle text-text-primary">Sort by</p>
              <p className="type-small mb-2 text-text-secondary">
                Status order: Expiring soon, Active, Expired, Revoked.
              </p>
              {options('h-12')}
            </div>
          </div>
          {/* 768 and up: dropdown under the trigger. */}
          <div
            id={`${menuId}-md`}
            role="menu"
            aria-label="Sort by"
            onKeyDown={onMenuKey}
            className="absolute top-full right-0 z-30 mt-1 hidden w-55 flex-col gap-0.5 rounded-md border border-border-default bg-bg-surface p-1 shadow-[0_4px_12px_#17171c1a] md:flex"
          >
            {options('h-10')}
          </div>
        </>
      ) : null}
    </div>
  );
}
