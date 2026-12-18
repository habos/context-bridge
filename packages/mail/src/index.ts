/**
 * Outgoing email. A `Mailer` sends one message; `smtpMailer` is the default transport (any SMTP
 * provider: SES, Postmark, Resend, Mailgun, a local relay), `logMailer` is for development and
 * `memoryMailer` for tests. Nothing here logs message text.
 */
import nodemailer from 'nodemailer';
import { log } from '@context-bridge/shared';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** SMTP via a connection URL, e.g. smtps://user:pass@smtp.example.com:465. */
export function smtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(m) {
      await transport.sendMail({ from, to: m.to, subject: m.subject, text: m.text, html: m.html });
    },
  };
}

/** Development only: records that a mail would be sent, without its text or address. */
export function logMailer(): Mailer {
  return {
    async send() {
      log.info('mail.skipped_no_smtp', {});
    },
  };
}

/** Tests: keeps every message in memory. */
export function memoryMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    sent,
    async send(m) {
      sent.push(m);
    },
  };
}

export function mailerFromEnv(env: {
  SMTP_URL?: string | undefined;
  MAIL_FROM?: string | undefined;
  NODE_ENV?: string | undefined;
}): Mailer {
  if (!env.SMTP_URL || !env.MAIL_FROM) {
    // Production must never skip notices quietly: refuse to start instead.
    if (env.NODE_ENV === 'production') {
      throw new Error('SMTP_URL and MAIL_FROM must be set in production.');
    }
    log.warn('mail.no_smtp_configured', {});
    return logMailer();
  }
  return smtpMailer(env.SMTP_URL, env.MAIL_FROM);
}

export * from './share-notice';
