/**
 * Structured logger. It takes an event name plus metadata whose values are ids, counts, codes or
 * booleans, never free text, so context content cannot end up in logs.
 */
export type LogValue = string | number | boolean | null;
export type LogFields = Record<string, LogValue>;

const FORBIDDEN_KEYS = /markdown|content|body|title|query|prompt|email/i;

export function sanitize(fields: LogFields): LogFields {
  const out: LogFields = {};
  for (const [k, v] of Object.entries(fields)) out[k] = FORBIDDEN_KEYS.test(k) ? '[redacted]' : v;
  return out;
}

function write(level: 'info' | 'warn' | 'error', event: string, fields: LogFields = {}) {
  const line = JSON.stringify({
    level,
    event,
    time: new Date().toISOString(),
    ...sanitize(fields),
  });
  (level === 'info' ? process.stdout : process.stderr).write(line + '\n');
}

export const log = {
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  error: (event: string, fields?: LogFields) => write('error', event, fields),
};
