import { describe, expect, it } from 'vitest';
import { isActive } from './nav-items';

describe('isActive', () => {
  it('keeps Shares active on share pages', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/', '/sent/k7m2x9qa')).toBe(true);
    expect(isActive('/', '/received/k7m2x9qa')).toBe(true);
    expect(isActive('/', '/tools')).toBe(false);
  });

  it('matches a section and its children only', () => {
    expect(isActive('/tools', '/tools')).toBe(true);
    expect(isActive('/tools', '/tools/connect')).toBe(true);
    expect(isActive('/tools', '/toolsx')).toBe(false);
    expect(isActive('/account', '/')).toBe(false);
  });
});
