/** Small Response helpers for the OAuth endpoints. Framework-free so the core runs in tests. */

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' } as const;

/**
 * Discovery, registration, token and revocation are called by AI tools, some of them from a
 * browser. They use no cookies, so any origin may call them. The authorize endpoint gets no CORS.
 */
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
} as const;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...NO_STORE, ...CORS_HEADERS, ...headers },
  });
}

/** RFC 6749 section 5.2 error body. `description` must never contain user content. */
export function oauthError(error: string, description: string, status = 400): Response {
  return json({ error, error_description: description }, status);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function redirect(location: string, status: 302 | 303 = 302): Response {
  return new Response(null, { status, headers: { Location: location, ...NO_STORE } });
}

/**
 * Error page for authorize requests we must not redirect (unknown client or redirect URI).
 * Plain text keeps it framework-free; the frontend may replace it with a styled page.
 */
export function errorPage(message: string, status = 400): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NO_STORE },
  });
}

/** Read an application/x-www-form-urlencoded body (token and revocation endpoints). */
export async function readForm(req: Request, maxBytes = 16_384): Promise<URLSearchParams | null> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/x-www-form-urlencoded')) return null;
  const text = await req.text();
  if (text.length > maxBytes) return null;
  return new URLSearchParams(text);
}
