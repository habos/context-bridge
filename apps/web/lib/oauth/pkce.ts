import { createHash, timingSafeEqual } from 'node:crypto';

/** S256 challenge: base64url(SHA-256(verifier)) without padding, always 43 characters. */
export function isValidCodeChallenge(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** RFC 7636 section 4.1: 43 to 128 unreserved characters. */
export function isValidCodeVerifier(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9._~-]{43,128}$/.test(value);
}

export function s256(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  const a = Buffer.from(s256(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}
