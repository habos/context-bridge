/**
 * The recipient notice (Figma 3.1). It carries the sender, the title, the share ID, an
 * "Open in context-bridge" button, a sample prompt to paste into an AI and, for people without
 * an account, an invite to sign in with Google. Never the shared content, never a download link.
 */
import type { MailMessage } from './index';

export interface ShareNoticeInput {
  to: string;
  senderName: string;
  senderEmail: string;
  title: string;
  shareId: string;
  expiresAt: Date;
  /** Public URL of the web app (APP_URL), no trailing slash. */
  appUrl: string;
  /** True when no context-bridge account uses the recipient's address yet. */
  invite: boolean;
}

/** Path of the received-share screen (Figma 3.2). Signed-out visitors are sent to sign in first. */
export const receivedSharePath = (shareId: string) => `/received/${shareId}`;

export function samplePrompt(senderName: string, title: string, shareId: string): string {
  return `Get the context ${senderName} shared with me about "${title}" (share ID ${shareId})`;
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Keep header values on one line. */
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, ' ').trim();

export function shareNotice(input: ShareNoticeInput): MailMessage {
  const sender = oneLine(input.senderName) || input.senderEmail;
  const title = oneLine(input.title);
  const openUrl = `${input.appUrl}${receivedSharePath(input.shareId)}`;
  const prompt = samplePrompt(sender, title, input.shareId);
  const expires = input.expiresAt.toISOString().slice(0, 10);

  const subject = `${sender} shared context with you: ${title}`.slice(0, 200);

  const text = [
    `${sender} (${input.senderEmail}) shared context with you on context-bridge.`,
    '',
    `Title: ${title}`,
    `Share ID: ${input.shareId}`,
    `Available until: ${expires}`,
    '',
    'To bring it into your AI, paste this prompt into an AI tool connected to context-bridge:',
    prompt,
    '',
    `Open in context-bridge: ${openUrl}`,
    ...(input.invite
      ? [
          '',
          `New to context-bridge? Sign in with Google as ${input.to} and connect your AI tool. It's free and takes a minute.`,
        ]
      : []),
    '',
    "You got this because someone shared with your address. If you don't know them, you can ignore this email.",
  ].join('\n');

  const h = escapeHtml;
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f6f7f9;font-family:Inter,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">
<tr><td>
<p style="margin:0 0 16px;font-size:16px"><strong>${h(sender)}</strong> (${h(input.senderEmail)}) shared context with you.</p>
<p style="margin:0 0 4px;font-size:20px;font-weight:600">${h(title)}</p>
<p style="margin:0 0 16px;font-size:14px;color:#4b5563">Share ID <code style="font-family:'JetBrains Mono',monospace">${h(input.shareId)}</code> · available until ${h(expires)}</p>
<p style="margin:0 0 8px;font-size:14px">Paste this into an AI tool connected to context-bridge:</p>
<p style="margin:0 0 20px;padding:12px;background:#f3f4f6;border-radius:8px;font-family:'JetBrains Mono',monospace;font-size:13px">${h(prompt)}</p>
<p style="margin:0 0 20px"><a href="${h(openUrl)}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600">Open in context-bridge</a></p>
${
  input.invite
    ? `<p style="margin:0 0 16px;font-size:14px">New to context-bridge? Sign in with Google as <strong>${h(input.to)}</strong> and connect your AI tool.</p>`
    : ''
}
<p style="margin:0;font-size:12px;color:#6b7280">You got this because someone shared with your address. If you don't know them, you can ignore this email.</p>
</td></tr></table></body></html>`;

  return { to: input.to, subject, text, html };
}
