/**
 * Embedding providers. The provider sits behind this interface so it can be swapped; the model
 * name is stored with every vector, and search only compares vectors from the same model.
 * Changing dimensions needs an ADR, a migration and a backfill (packages/db/schema.ts).
 */
import { EMBEDDING_DIMENSIONS } from '@context-bridge/db/schema';
import { log } from '@context-bridge/shared';

export interface EmbeddingProvider {
  /** Stored next to each vector, e.g. "voyage-4". */
  readonly model: string;
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

export class EmbeddingError extends Error {}

/**
 * Voyage AI (https://docs.voyageai.com/reference/embeddings-api). Sends text to Voyage:
 * only used once Harry has approved the provider (issue #9).
 */
export function voyageProvider(opts: {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): EmbeddingProvider {
  const model = opts.model ?? 'voyage-4';
  const doFetch = opts.fetch ?? fetch;
  return {
    model,
    async embed(texts, kind) {
      const res = await doFetch(`${opts.baseUrl ?? 'https://api.voyageai.com'}/v1/embeddings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: texts,
          model,
          input_type: kind,
          output_dimension: EMBEDDING_DIMENSIONS,
          truncation: true,
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      });
      // Never include the response body in errors: some APIs echo the input back.
      if (!res.ok) throw new EmbeddingError(`Embedding request failed with status ${res.status}.`);
      const body = (await res.json()) as { data?: { embedding?: unknown; index?: number }[] };
      const data = [...(body.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const vectors = data.map((d) => d.embedding);
      if (
        vectors.length !== texts.length ||
        !vectors.every((v) => Array.isArray(v) && v.length === EMBEDDING_DIMENSIONS)
      ) {
        throw new EmbeddingError('Embedding response has the wrong shape.');
      }
      return vectors as number[][];
    },
  };
}

/** Pick the provider from env. None configured: search runs on full-text alone. */
export function embeddingProviderFromEnv(env: {
  EMBEDDING_PROVIDER?: string | undefined;
  VOYAGE_API_KEY?: string | undefined;
  EMBEDDING_MODEL?: string | undefined;
}): EmbeddingProvider | null {
  switch (env.EMBEDDING_PROVIDER ?? 'none') {
    case 'none':
      return null;
    case 'voyage':
      if (!env.VOYAGE_API_KEY) throw new Error('EMBEDDING_PROVIDER=voyage needs VOYAGE_API_KEY.');
      return voyageProvider({
        apiKey: env.VOYAGE_API_KEY,
        ...(env.EMBEDDING_MODEL ? { model: env.EMBEDDING_MODEL } : {}),
      });
    default:
      throw new Error(`Unknown EMBEDDING_PROVIDER "${env.EMBEDDING_PROVIDER}".`);
  }
}

/** Text we embed for an entry: title and body. Bounded so one request stays small. */
export function entryText(title: string, markdown: string): string {
  return `${title}\n\n${markdown}`.slice(0, 60_000);
}

/** Embed and return, or null on any failure (logged by name only). Search falls back to full-text. */
export async function tryEmbed(
  provider: EmbeddingProvider | null,
  text: string,
  kind: 'document' | 'query',
): Promise<{ vector: number[]; model: string } | null> {
  if (!provider) return null;
  try {
    const [vector] = await provider.embed([text], kind);
    return vector ? { vector, model: provider.model } : null;
  } catch (err) {
    log.warn('embedding.failed', { kind, error: err instanceof Error ? err.name : 'unknown' });
    return null;
  }
}
