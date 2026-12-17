import 'server-only';
import { createHash } from 'node:crypto';

/**
 * One JSON line per event on stdout/stderr, for log shippers. Never put a body, a header, a key, a token, a document
 * or an email in an event: only fixed fields. A user is identified by a short hash so a support request can be matched
 * to log lines without the log holding the user id itself. Off under tests (NODE_ENV=test) unless WRITEPAD_LOG=on.
 */
const enabled = () => (process.env.WRITEPAD_LOG ?? (process.env.NODE_ENV === 'test' ? 'off' : 'on')) !== 'off';

export const who = (id: string) => (id === 'anonymous' ? id : createHash('sha256').update(id).digest('hex').slice(0, 10));

export type LogLevel = 'info' | 'warn' | 'error';
export function logEvent(level: LogLevel, event: string, fields: Record<string, string | number | boolean | null | undefined>) {
  if (!enabled()) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...fields });
  (level === 'info' ? process.stdout : process.stderr).write(line + '\n');
}

/** A caller-supplied request id is kept only if it is short and plain, so it cannot inject log lines or headers. */
export function requestId(incoming: string | null, make: () => string): string {
  return incoming && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : make();
}
