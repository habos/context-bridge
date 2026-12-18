import { lt, sql } from 'drizzle-orm';
import { rateLimits } from '../schema';
import type { Database } from './client';

/**
 * Counts actions per key in fixed windows. The default is Postgres-backed so it works on any host
 * (no Redis or KV needed); swap the implementation behind this interface if load ever needs it.
 */
export interface RateLimiter {
  /**
   * Add `cost` to the key's current window. Returns false, without counting, when that would go
   * over `limit`.
   */
  consume(
    key: string,
    opts: { limit: number; windowSeconds: number; cost?: number },
  ): Promise<boolean>;
}

export function postgresRateLimiter(db: Database, now: () => Date = () => new Date()): RateLimiter {
  return {
    async consume(key, { limit, windowSeconds, cost = 1 }) {
      if (cost > limit) return false;
      const at = now().getTime();
      const windowStart = new Date(at - (at % (windowSeconds * 1000)));
      // One statement: insert or add, but only while the total stays within the limit.
      const rows = await db
        .insert(rateLimits)
        .values({ key, windowStart, count: cost })
        .onConflictDoUpdate({
          target: [rateLimits.key, rateLimits.windowStart],
          set: { count: sql`${rateLimits.count} + ${cost}` },
          setWhere: sql`${rateLimits.count} + ${cost} <= ${limit}`,
        })
        .returning({ count: rateLimits.count });
      const ok = rows.length > 0 && rows[0]!.count <= limit;
      // Housekeeping: drop windows older than a day, now and then.
      if (Math.random() < 0.01) {
        await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(at - 86_400_000)));
      }
      return ok;
    },
  };
}
