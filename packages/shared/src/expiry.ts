const DAY_MS = 24 * 60 * 60 * 1000;

/** Every share expires. 30 days unless the sender picks another date. */
export const DEFAULT_EXPIRY_DAYS = 30;
/** No share lasts longer than one year after it was created. */
export const MAX_EXPIRY_DAYS = 365;
/** A live share counts as "Expiring soon" inside this window. */
export const EXPIRING_SOON_DAYS = 7;
/** Quick picks shown in the share review and share detail screens. */
export const EXPIRY_QUICK_PICKS_DAYS = [7, 30, 90, 365] as const;

export class ExpiryError extends Error {}

/**
 * Resolve the expiry for a new or edited share. Enforced server-side, whatever the client sent.
 * @param createdAt when the share was (or is being) created
 * @param requested an explicit date, or undefined for the default
 */
export function resolveExpiry(createdAt: Date, requested?: Date): Date {
  if (!requested) return new Date(createdAt.getTime() + DEFAULT_EXPIRY_DAYS * DAY_MS);
  const max = createdAt.getTime() + MAX_EXPIRY_DAYS * DAY_MS;
  if (Number.isNaN(requested.getTime())) throw new ExpiryError('Expiry is not a valid date.');
  if (requested.getTime() <= createdAt.getTime())
    throw new ExpiryError('Expiry must be in the future.');
  if (requested.getTime() > max)
    throw new ExpiryError(
      `Expiry can be at most ${MAX_EXPIRY_DAYS} days after the share was created.`,
    );
  return requested;
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function isExpiringSoon(expiresAt: Date, now: Date): boolean {
  const left = expiresAt.getTime() - now.getTime();
  return left > 0 && left <= EXPIRING_SOON_DAYS * DAY_MS;
}
