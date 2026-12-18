import { describe, expect, it } from 'vitest';
import { ExpiryError, isExpiringSoon, resolveExpiry } from './expiry';

const created = new Date('2026-12-18T12:00:00Z');
const days = (n: number) => new Date(created.getTime() + n * 86_400_000);

describe('resolveExpiry', () => {
  it('defaults to 30 days', () => expect(resolveExpiry(created)).toEqual(days(30)));
  it('accepts exactly one year', () =>
    expect(resolveExpiry(created, days(365))).toEqual(days(365)));
  it('rejects more than one year', () =>
    expect(() => resolveExpiry(created, days(366))).toThrow(ExpiryError));
  it('rejects the past', () => expect(() => resolveExpiry(created, days(-1))).toThrow(ExpiryError));
  it('rejects invalid dates', () =>
    expect(() => resolveExpiry(created, new Date('nope'))).toThrow(ExpiryError));
});

describe('isExpiringSoon', () => {
  it('is true inside 7 days and false after expiry', () => {
    expect(isExpiringSoon(days(7), created)).toBe(true);
    expect(isExpiringSoon(days(8), created)).toBe(false);
    expect(isExpiringSoon(days(0), created)).toBe(false);
  });
});
