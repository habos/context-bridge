/** Crockford base32, lower case, without i, l, o, u, so IDs are easy to read aloud and type. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const SHARE_ID_LENGTH = 8;
export const SHARE_ID_PATTERN = new RegExp(`^[${ALPHABET}]{${SHARE_ID_LENGTH}}$`);

/** A short public share ID, e.g. "k7m2x9qa". The database enforces uniqueness; retry on conflict. */
export function newShareId(): string {
  // 32 divides 256, so taking each random byte modulo 32 is unbiased.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(SHARE_ID_LENGTH));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function normalizeShareId(input: string): string | null {
  const id = input.trim().toLowerCase();
  return SHARE_ID_PATTERN.test(id) ? id : null;
}
