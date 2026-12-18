/**
 * context-bridge database schema. Standard Postgres 15+ plus the `vector` extension only.
 * Rules: .claude/skills/db-migrations/SKILL.md. Generate migrations with `pnpm db:generate`.
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  primaryKey,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';

/** Embedding size. Changing it needs an ADR, a migration and a re-embed backfill. */
export const EMBEDDING_DIMENSIONS = 1024;

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () =>
  ts('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Web sign-in (Better Auth core tables, plural names, Google is the only provider)
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: ts('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: ts('access_token_expires_at'),
    refreshTokenExpiresAt: ts('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('accounts_user_idx').on(t.userId)],
);

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// MCP OAuth 2.1 (we are the authorization server; tokens stored only as hashes)
// ---------------------------------------------------------------------------

/** AI tools registered through dynamic client registration. Public clients, PKCE required. */
export const oauthClients = pgTable('oauth_clients', {
  id: text('id').primaryKey(), // client_id
  name: text('name').notNull(),
  redirectUris: text('redirect_uris').array().notNull(),
  createdAt: createdAt(),
});

/** A connected AI tool for one user, with the scopes the user picked (Figma 1.4, 4.3). */
export const oauthGrants = pgTable(
  'oauth_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    scopes: text('scopes').array().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    lastUsedAt: ts('last_used_at'),
    revokedAt: ts('revoked_at'),
  },
  (t) => [index('oauth_grants_user_idx').on(t.userId)],
);

/** Authorization codes: single use, short lived, bound to PKCE challenge and redirect URI. */
export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  grantId: uuid('grant_id')
    .notNull()
    .references(() => oauthGrants.id, { onDelete: 'cascade' }),
  codeChallenge: text('code_challenge').notNull(),
  redirectUri: text('redirect_uri').notNull(),
  resource: text('resource').notNull(),
  expiresAt: ts('expires_at').notNull(),
  consumedAt: ts('consumed_at'),
  createdAt: createdAt(),
});

/** Access and refresh tokens. Refresh tokens rotate: `replacedBy` links the chain. */
export const oauthTokens = pgTable(
  'oauth_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grantId: uuid('grant_id')
      .notNull()
      .references(() => oauthGrants.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['access', 'refresh'] }).notNull(),
    tokenHash: text('token_hash').notNull(),
    resource: text('resource').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    replacedBy: uuid('replaced_by'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('oauth_tokens_hash_idx').on(t.tokenHash),
    index('oauth_tokens_grant_idx').on(t.grantId),
  ],
);

// ---------------------------------------------------------------------------
// Context and sharing
// ---------------------------------------------------------------------------

export const contextEntries = pgTable(
  'context_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    markdown: text('markdown').notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceTool: text('source_tool'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    search: tsvector('search')
      .notNull()
      .generatedAlwaysAs(
        (): SQL =>
          sql`setweight(to_tsvector('english', coalesce(${contextEntries.title}, '')), 'A') || setweight(to_tsvector('english', coalesce(${contextEntries.markdown}, '')), 'B')`,
      ),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingModel: text('embedding_model'),
  },
  (t) => [
    index('context_entries_author_idx').on(t.authorId),
    index('context_entries_search_idx').using('gin', t.search),
    index('context_entries_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

export const shares = pgTable(
  'shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Public short ID shown in emails and prompts. */
    shareId: text('share_id').notNull(),
    entryId: uuid('entry_id')
      .notNull()
      .references(() => contextEntries.id, { onDelete: 'cascade' }),
    senderId: text('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
  },
  (t) => [
    uniqueIndex('shares_share_id_idx').on(t.shareId),
    index('shares_sender_idx').on(t.senderId),
    check('shares_expiry_max_1y', sql`${t.expiresAt} <= ${t.createdAt} + interval '1 year'`),
    check('shares_expiry_future', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

export const shareRecipients = pgTable(
  'share_recipients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sharePk: uuid('share_pk')
      .notNull()
      .references(() => shares.id, { onDelete: 'cascade' }),
    /** Lower-cased. A recipient without an account gets access once they sign in with it. */
    email: text('email').notNull(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** First MCP fetch or dashboard download. Never triggers a notification. */
    firstFetchedAt: ts('first_fetched_at'),
    notifiedAt: ts('notified_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('share_recipients_share_email_idx').on(t.sharePk, t.email),
    index('share_recipients_email_idx').on(t.email),
    index('share_recipients_user_idx').on(t.userId),
    check('share_recipients_email_lower', sql`${t.email} = lower(${t.email})`),
  ],
);

/** Who did what, for the share detail audit trail. Metadata holds ids and codes, never content. */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    sharePk: uuid('share_pk').references(() => shares.id, { onDelete: 'cascade' }),
    action: text('action', {
      enum: [
        'share.created',
        'share.fetched',
        'share.downloaded',
        'share.revoked',
        'share.expiry_changed',
        'grant.created',
        'grant.scopes_changed',
        'grant.revoked',
        'account.exported',
      ],
    }).notNull(),
    metadata: jsonb('metadata').$type<Record<string, string | number | boolean | null>>(),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_events_share_idx').on(t.sharePk),
    index('audit_events_actor_idx').on(t.actorId),
  ],
);

/**
 * Fixed-window counters behind the RateLimiter interface (packages/db/src/rate-limit.ts).
 * Keys hold ids and limit names only, never emails or content.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    windowStart: ts('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
