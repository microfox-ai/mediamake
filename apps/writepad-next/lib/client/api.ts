import { withBase } from './base';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any) { super(message); }
}

/** Calls our own API. All routes answer { ok, data } or { ok: false, error }. */
export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown, init: { signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(withBase(url), { method, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: init.signal, keepalive: init.keepalive, credentials: 'same-origin' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'Cannot reach the server');
  }
  let payload: any = null;
  try { payload = await res.json(); } catch { /* not json */ }
  if (!payload?.ok) throw new ApiError(res.status, payload?.error?.code ?? 'error', payload?.error?.message ?? `Request failed (${res.status})`, payload?.error?.details);
  return payload.data as T;
}

/**
 * Calls a streaming route (NDJSON): `onEvent` runs for every event as it arrives. Errors that happen before the
 * first event throw an ApiError like api() does; a `{type:'error'}` event throws one too.
 */
export async function apiStream<E extends { type: string }>(url: string, body: unknown, onEvent: (e: E) => void, init: { signal?: AbortSignal } = {}): Promise<void> {
  let res: Response;
  try { res = await fetch(withBase(url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: init.signal, credentials: 'same-origin' }); }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new ApiError(0, 'network', 'Cannot reach the server'); }
  if (!res.ok || !res.body) {
    let p: any = null; try { p = await res.json(); } catch { /* not json */ }
    throw new ApiError(res.status, p?.error?.code ?? 'error', p?.error?.message ?? `Request failed (${res.status})`, p?.error?.details);
  }
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  const handle = (line: string) => {
    if (!line.trim()) return;
    const ev = JSON.parse(line) as E | { type: 'error'; code: string; message: string };
    if (ev.type === 'error') throw new ApiError(502, (ev as any).code, (ev as any).message);
    onEvent(ev as E);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number; while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
  }
  handle(buf + dec.decode());
}

export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString();
};

export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const dirName = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
