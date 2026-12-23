import { describe, expect, it } from 'vitest';
import { deleteDialogBody } from './account-copy';

describe('deleteDialogBody', () => {
  it('matches the 4.4a copy', () => {
    expect(deleteDialogBody(12, 3)).toBe(
      'This permanently deletes your account, the 12 shares you sent (recipients lose access straight away) and your 3 connected tools. Download your data first if you want a copy.',
    );
  });

  it('uses the singular for one', () => {
    expect(deleteDialogBody(1, 1)).toContain('the 1 share you sent');
    expect(deleteDialogBody(1, 1)).toContain('your 1 connected tool.');
  });
});
