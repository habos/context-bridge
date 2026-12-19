import { z } from 'zod';
import { MAX_EXPIRY_DAYS } from './expiry';
import { SORT_OPTIONS, STATUS_FILTERS } from './status';

/** Context entry types. Extend with an ADR and a migration-free change (stored as text). */
export const CONTEXT_TYPES = ['meeting_recap', 'decision', 'spec', 'notes', 'other'] as const;

const shareId = z.string().trim().min(1).max(32).describe('The share ID, e.g. "k7m2x9qa".');

export const shareContextInput = z.object({
  title: z.string().trim().min(1).max(200),
  type: z.enum(CONTEXT_TYPES).default('notes'),
  markdown: z.string().min(1).max(200_000).describe('The full context package, in markdown.'),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  sourceTool: z.string().trim().max(80).optional().describe('The AI tool this was written in.'),
  recipients: z.array(z.email()).min(1).max(50),
  expiresAt: z.iso
    .datetime({ offset: true })
    .optional()
    .describe(`When the share expires. Default 30 days, at most ${MAX_EXPIRY_DAYS} days.`),
  confirmed: z
    .boolean()
    .default(false)
    .describe(
      'Leave false (the default) to get a draft for the user to review; nothing is sent. ' +
        'Set true only after the user saw the draft, recipients and expiry and said yes.',
    ),
  draftId: z
    .string()
    .regex(/^[0-9a-z]{1,12}-[0-9a-f]{16}-[0-9a-f]{64}$/)
    .optional()
    .describe(
      'The draftId from the draft result. Required with confirmed: true, together with exactly the drafted arguments.',
    ),
});

export const findSharedContextInput = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe('What the user is looking for, in their words.'),
  direction: z.enum(['received', 'sent', 'both']).default('received'),
  limit: z.number().int().min(1).max(20).default(5),
});

export const getContextInput = z.object({ shareId });

export const listSharesInput = z.object({
  direction: z.enum(['received', 'sent']).default('received'),
  status: z.enum(STATUS_FILTERS).default('all'),
  sort: z.enum(SORT_OPTIONS).default('newest'),
  cursor: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export const revokeShareInput = z.object({ shareId });

export type ShareContextInput = z.infer<typeof shareContextInput>;
export type FindSharedContextInput = z.infer<typeof findSharedContextInput>;
export type GetContextInput = z.infer<typeof getContextInput>;
export type ListSharesInput = z.infer<typeof listSharesInput>;
export type RevokeShareInput = z.infer<typeof revokeShareInput>;
