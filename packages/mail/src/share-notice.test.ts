import { describe, expect, it } from 'vitest';
import { mailerFromEnv } from './index';
import { samplePrompt, shareNotice } from './share-notice';

const base = {
  to: 'alex@example.test',
  senderName: 'Sam Rivera',
  senderEmail: 'sam@example.test',
  title: 'Q3 launch',
  shareId: 'k7m2x9qa',
  expiresAt: new Date('2027-01-17T12:00:00Z'),
  appUrl: 'https://app.test',
  invite: false,
};

describe('shareNotice', () => {
  it('has sender, title, share ID, open link and sample prompt', () => {
    const m = shareNotice(base);
    expect(m.to).toBe('alex@example.test');
    expect(m.subject).toBe('Sam Rivera shared context with you: Q3 launch');
    expect(m.text).toContain('Share ID: k7m2x9qa');
    expect(m.text).toContain('https://app.test/received/k7m2x9qa');
    expect(m.text).toContain(samplePrompt('Sam Rivera', 'Q3 launch', 'k7m2x9qa'));
    expect(m.text).toContain('2027-01-17');
    expect(m.text).not.toContain('New to context-bridge?');
  });

  it('invites people without an account', () => {
    expect(shareNotice({ ...base, invite: true }).text).toContain(
      'Sign in with Google as alex@example.test',
    );
  });

  it('escapes HTML and keeps the subject on one line', () => {
    const m = shareNotice({
      ...base,
      title: '<img src=x onerror=alert(1)>\r\nBcc: x@evil',
      senderName: 'Sam "<b>"',
    });
    expect(m.html).not.toContain('<img');
    expect(m.html).not.toContain('<b>');
    expect(m.html).toContain('&lt;img');
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
});

describe('mailerFromEnv', () => {
  it('refuses to start in production without SMTP settings', () => {
    expect(() => mailerFromEnv({ NODE_ENV: 'production' })).toThrow(/SMTP_URL/);
    expect(() => mailerFromEnv({ NODE_ENV: 'production', SMTP_URL: 'smtp://x' })).toThrow();
    expect(() => mailerFromEnv({ NODE_ENV: 'development' })).not.toThrow();
  });
});
