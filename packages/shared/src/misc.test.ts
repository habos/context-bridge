import { describe, expect, it } from 'vitest';
import { hasScope, parseScopes } from './scopes';
import { newShareId, normalizeShareId } from './share-id';
import { sanitize } from './logger';
import { shareContextInput } from './tools';

describe('scopes', () => {
  it('parses known scopes and drops unknown ones', () =>
    expect(parseScopes('read  share admin')).toEqual(['share', 'read']));
  it('maps tools to scopes', () => {
    expect(hasScope(['read'], 'get_context')).toBe(true);
    expect(hasScope(['read'], 'share_context')).toBe(false);
    expect(hasScope(['share', 'read'], 'revoke_share')).toBe(false);
  });
});

describe('share IDs', () => {
  it('generates normalisable IDs', () => {
    const id = newShareId();
    expect(normalizeShareId(` ${id.toUpperCase()} `)).toBe(id);
  });
  it('rejects malformed IDs', () => expect(normalizeShareId('../etc')).toBeNull());
});

describe('logger', () => {
  it('redacts content-like keys', () =>
    expect(sanitize({ markdown: 'secret', shareId: 'k7m2x9qa' })).toEqual({
      markdown: '[redacted]',
      shareId: 'k7m2x9qa',
    }));
});

describe('shareContextInput', () => {
  it('defaults to a draft (confirmed false) and accepts a draftId', () => {
    const base = { title: 'Q3 launch recap', markdown: '# Recap', recipients: ['sam@example.com'] };
    expect(shareContextInput.parse(base).confirmed).toBe(false);
    expect(
      shareContextInput.safeParse({
        ...base,
        confirmed: true,
        draftId: `mb3k2x-${'b'.repeat(16)}-${'a'.repeat(64)}`,
      }).success,
    ).toBe(true);
    expect(shareContextInput.safeParse({ ...base, draftId: 'BAD id' }).success).toBe(false);
  });
});
