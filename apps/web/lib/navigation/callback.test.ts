import { describe, expect, it } from 'vitest';
import { inviteShareId, safeCallbackPath } from './callback';

describe('safeCallbackPath', () => {
  it.each([
    ['/', '/'],
    ['/received/k7m2x9qa', '/received/k7m2x9qa'],
    ['/oauth/consent?client_id=a&scope=read', '/oauth/consent?client_id=a&scope=read'],
  ])('keeps the relative path %s', (raw, expected) => {
    expect(safeCallbackPath(raw)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    '',
    'https://evil.example/',
    '//evil.example/path',
    '/\\evil.example',
    'javascript:alert(1)',
    '/ok\nSet-Cookie: x',
    'received/k7m2x9qa',
    `/${'a'.repeat(2048)}`,
  ])('falls back to / for %s', (raw) => {
    expect(safeCallbackPath(raw)).toBe('/');
  });

  it('takes the first value of a repeated parameter', () => {
    expect(safeCallbackPath(['/sent/k7m2x9qa', 'https://evil.example'])).toBe('/sent/k7m2x9qa');
  });
});

describe('inviteShareId', () => {
  it('reads the share ID from an email notice link', () => {
    expect(inviteShareId('/received/K7M2X9QA')).toBe('k7m2x9qa');
    expect(inviteShareId('/received/k7m2x9qa?from=email')).toBe('k7m2x9qa');
  });

  it('ignores other paths', () => {
    expect(inviteShareId('/')).toBeNull();
    expect(inviteShareId('/sent/k7m2x9qa')).toBeNull();
    expect(inviteShareId('/received/k7m2x9qa9')).toBeNull();
  });
});
