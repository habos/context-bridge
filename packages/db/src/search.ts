/**
 * Natural-language retrieval over shares the viewer may read: Postgres full-text search plus
 * pgvector cosine similarity, merged with reciprocal rank fusion (RRF). Only live shares (not
 * revoked, not expired) the viewer sent or received are ever candidates, on both legs.
 */
import { sql, type SQL } from 'drizzle-orm';
import { normalizeShareId } from '@context-bridge/shared';
import { EMBEDDING_DIMENSIONS, contextEntries, shareRecipients, shares, users } from '../schema';
import type { Database } from './client';
import { recipientIsViewer, type Viewer } from './share-access';

export interface SearchInput {
  query: string;
  direction: 'received' | 'sent' | 'both';
  limit: number;
  /** Query embedding and the model that made it; omit for full-text only. */
  queryEmbedding?: { vector: number[]; model: string };
}

export interface SearchHit {
  shareId: string;
  title: string;
  type: string;
  sender: { name: string; email: string };
  sharedAt: Date;
  expiresAt: Date;
  direction: 'received' | 'sent';
  score: number;
}

/** RRF constant from Cormack et al.; 60 is the usual choice. */
const RRF_K = 60;
/** Candidates each leg contributes before fusion. */
const LEG_LIMIT = 50;

function readableShares(viewer: Viewer, direction: SearchInput['direction'], now: Date): SQL {
  const sent = sql`${shares.senderId} = ${viewer.id}`;
  const received = sql`exists (select 1 from ${shareRecipients} where ${shareRecipients.sharePk} = ${shares.id} and ${recipientIsViewer(viewer)})`;
  const who =
    direction === 'sent'
      ? sent
      : direction === 'received'
        ? received
        : sql`(${sent} or ${received})`;
  return sql`${shares.revokedAt} is null and ${shares.expiresAt} > ${now} and ${who}`;
}

export function toVectorLiteral(v: number[]): string {
  if (v.length !== EMBEDDING_DIMENSIONS || !v.every(Number.isFinite)) {
    throw new Error(`Embedding must have ${EMBEDDING_DIMENSIONS} finite numbers.`);
  }
  return `[${v.join(',')}]`;
}

export async function searchShares(
  db: Database,
  viewer: Viewer,
  input: SearchInput,
  now = new Date(),
): Promise<SearchHit[]> {
  const where = readableShares(viewer, input.direction, now);
  // Clients pass whole questions ("what did we decide about pricing for the launch"), so the
  // full-text leg matches ANY of the query's lexemes. Shares that match all of them (the
  // websearch AND query) rank first, then by cover density over the OR query.
  const allTerms = sql`websearch_to_tsquery('english', ${input.query})`;
  const anyTerm = sql`replace(plainto_tsquery('english', ${input.query})::text, ' & ', ' | ')::tsquery`;

  const fts = sql`
    select ${shares.id} as share_pk,
           row_number() over (
             order by (${contextEntries.search} @@ ${allTerms}) desc,
                      ts_rank_cd(${contextEntries.search}, ${anyTerm}) desc,
                      ${shares.createdAt} desc) as rank
    from ${shares} join ${contextEntries} on ${contextEntries.id} = ${shares.entryId}
    where ${where} and ${contextEntries.search} @@ ${anyTerm}
    order by rank limit ${LEG_LIMIT}`;

  const vec = input.queryEmbedding
    ? sql`
    select ${shares.id} as share_pk,
           row_number() over (order by ${contextEntries.embedding} <=> ${toVectorLiteral(input.queryEmbedding.vector)}::vector) as rank
    from ${shares} join ${contextEntries} on ${contextEntries.id} = ${shares.entryId}
    where ${where} and ${contextEntries.embedding} is not null
      and ${contextEntries.embeddingModel} = ${input.queryEmbedding.model}
    order by rank limit ${LEG_LIMIT}`
    : null;

  // Exact share ID in the query (e.g. "share ID k7m2x9qa") always comes first when readable.
  const idTokens = [
    ...new Set(
      input.query
        .split(/[^0-9a-zA-Z]+/)
        .map(normalizeShareId)
        .filter((x): x is string => x !== null),
    ),
  ];
  const byId = idTokens.length
    ? sql`
    select ${shares.id} as share_pk, 1 as rank
    from ${shares}
    where ${where} and ${shares.shareId} in (${sql.join(
      idTokens.map((t) => sql`${t}`),
      sql`, `,
    )})`
    : null;

  const legs: SQL[] = [sql`select share_pk, 1.0 / (${RRF_K} + rank) as s from (${fts}) f`];
  if (vec) legs.push(sql`select share_pk, 1.0 / (${RRF_K} + rank) as s from (${vec}) v`);
  if (byId) legs.push(sql`select share_pk, 1.0 as s from (${byId}) i`);

  const result = await db.execute<{
    share_id: string;
    title: string;
    type: string;
    sender_name: string;
    sender_email: string;
    created_at: Date | string;
    expires_at: Date | string;
    sender_id: string;
    score: string | number;
  }>(sql`
    with fused as (
      select share_pk, sum(s) as score from (${sql.join(legs, sql` union all `)}) legs group by share_pk
    )
    select ${shares.shareId} as share_id, ${contextEntries.title} as title, ${contextEntries.type} as type,
           ${users.name} as sender_name, ${users.email} as sender_email, ${shares.senderId} as sender_id,
           ${shares.createdAt} as created_at, ${shares.expiresAt} as expires_at, fused.score as score
    from fused
    join ${shares} on ${shares.id} = fused.share_pk
    join ${contextEntries} on ${contextEntries.id} = ${shares.entryId}
    join ${users} on ${users.id} = ${shares.senderId}
    order by fused.score desc, ${shares.createdAt} desc
    limit ${input.limit}`);

  return result.rows.map((r) => ({
    shareId: r.share_id,
    title: r.title,
    type: r.type,
    sender: { name: r.sender_name, email: r.sender_email },
    sharedAt: new Date(r.created_at),
    expiresAt: new Date(r.expires_at),
    direction: r.sender_id === viewer.id ? 'sent' : 'received',
    score: Number(r.score),
  }));
}

/** Store an entry's embedding with the model that made it. */
export async function setEntryEmbedding(
  db: Database,
  entryId: string,
  embedding: { vector: number[]; model: string },
): Promise<void> {
  await db.execute(
    sql`update ${contextEntries} set embedding = ${toVectorLiteral(embedding.vector)}::vector, embedding_model = ${embedding.model} where ${contextEntries.id} = ${entryId}`,
  );
}
