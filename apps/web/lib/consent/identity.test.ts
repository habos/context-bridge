import { describe, expect, it } from 'vitest';
import { isUnverifiedClient } from './identity';

const web = (host: string) => ({ kind: 'website' as const, host });

describe('isUnverifiedClient (Figma 1.4b)', () => {
  it('trusts a verified name that returns to its own domain or a subdomain', () => {
    expect(isUnverifiedClient({ verified: true, host: 'claude.ai' }, web('claude.ai'))).toBe(false);
    expect(isUnverifiedClient({ verified: true, host: 'claude.ai' }, web('app.claude.ai'))).toBe(
      false,
    );
  });

  it('flags a verified name that returns to another site', () => {
    expect(isUnverifiedClient({ verified: true, host: 'claude.ai' }, web('some-other.site'))).toBe(
      true,
    );
    expect(isUnverifiedClient({ verified: true, host: 'claude.ai' }, web('evilclaude.ai'))).toBe(
      true,
    );
  });

  it('flags every self-registered name', () => {
    expect(isUnverifiedClient({ verified: false, host: null }, web('tool.example'))).toBe(true);
    expect(
      isUnverifiedClient({ verified: false, host: null }, { kind: 'this_device', host: null }),
    ).toBe(true);
  });
});
