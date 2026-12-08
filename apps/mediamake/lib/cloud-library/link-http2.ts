/**
 * Pages over HTTP/2, for the sync's readers (./link-readers `ReadIo.page`). DistroKid's HyperFollow
 * pages answer a plainly named client over HTTP/2 and turn the same client away over HTTP/1.1,
 * which is what `fetch` speaks. One connection a site, kept for the run and closed after it.
 *
 * Node only: the route makes one a sync and closes it.
 */
import http2 from 'node:http2';
import { AGENT } from './link-readers';

const TIMEOUT = 20_000;

export function http2Pages(): { page: (url: string) => Promise<{ status: number; text: string }>; close: () => void } {
  const sessions = new Map<string, http2.ClientHttp2Session>();
  const sessionOf = (origin: string) => {
    let session = sessions.get(origin);
    if (!session || session.closed || session.destroyed) {
      session = http2.connect(origin);
      // a failed connection fails its requests, which the reader reports: nothing to do here
      session.on('error', () => undefined);
      sessions.set(origin, session);
    }
    return session;
  };
  return {
    page: url =>
      new Promise((resolve, reject) => {
        const at = new URL(url);
        const request = sessionOf(at.origin).request({ ':path': `${at.pathname}${at.search}`, 'user-agent': AGENT, accept: 'text/html' });
        let status = 0;
        const chunks: Buffer[] = [];
        request.on('response', headers => (status = Number(headers[':status']) || 0));
        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => resolve({ status, text: Buffer.concat(chunks).toString('utf8') }));
        request.on('error', reject);
        request.setTimeout(TIMEOUT, () => {
          request.close();
          reject(new Error('it took too long'));
        });
        request.end();
      }),
    close: () => {
      for (const session of sessions.values()) session.close();
      sessions.clear();
    },
  };
}
