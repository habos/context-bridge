/**
 * Where to send someone after sign-in. Only same-site relative paths are kept, so a crafted
 * `callbackURL` can never bounce a fresh session to another site (open redirect).
 */
export function safeCallbackPath(raw: string | string[] | undefined | null): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || value.length > 2048) return '/';
  // One leading slash, no protocol-relative `//host`, no backslash tricks, no control characters.
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (value.includes('\\') || [...value].some((c) => c.charCodeAt(0) < 0x20 || c === '\u007f')) {
    return '/';
  }
  try {
    const url = new URL(value, 'http://local.invalid');
    if (url.origin !== 'http://local.invalid') return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

const RECEIVED_PATH = /^\/received\/([0-9a-z]{8})(?:[/?#]|$)/i;

/**
 * The share ID in an email notice link (`/received/<shareId>`), so the sign-in screen can show
 * frame 1.1b. Only what is already in the link is shown: nothing about the share is looked up
 * for a visitor who is not signed in.
 */
export function inviteShareId(callbackPath: string): string | null {
  const match = RECEIVED_PATH.exec(callbackPath);
  return match ? match[1]!.toLowerCase() : null;
}
