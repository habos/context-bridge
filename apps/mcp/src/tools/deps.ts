import type { Database, RateLimiter } from '@context-bridge/db';
import type { Mailer } from '@context-bridge/mail';
import type { EmbeddingProvider } from '../embeddings';

/** What tool handlers need besides the caller's identity, which always comes from the token. */
export interface ToolDeps {
  db: Database;
  mailer: Mailer;
  rateLimiter: RateLimiter;
  /** Public URL of the web app (the OAuth issuer), for links in emails. */
  appUrl: string;
  /** Null or absent: search uses full-text only and nothing is embedded. */
  embeddings?: EmbeddingProvider | null;
  /** Signs share drafts. Unset (development and tests): a random key for this process. */
  draftSecret?: string;
  now?: () => Date;
}
