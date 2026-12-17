import 'server-only';
import { randomBytes } from 'node:crypto';
import { z, type ZodType } from 'zod';
import { AppError, tooLarge } from './errors';
import { assertSameOrigin, authenticate, type Principal } from './auth';
import { enforceRate, type Bucket } from './rate-limit';
import { logEvent, requestId, who } from './log';

const MAX_BODY_BYTES_DEFAULT = 3_000_000; // a 2 MB document plus JSON overhead

type Obj = Record<string, unknown>;
export interface RouteSpec<P extends ZodType | undefined, Q extends ZodType | undefined, B extends ZodType | undefined, O extends ZodType> {
  /** 'user' (default): must be signed in. 'none': public (login, health). */
  auth?: 'user' | 'none';
  /** Which rate limit applies. Defaults to 'read' for GET and 'write' otherwise. */
  rate?: Bucket;
  /** Strict schemas (unknown fields are rejected). */
  params?: P;
  query?: Q;
  body?: B;
  /** Shapes what leaves the server. */
  output: O;
  maxBodyBytes?: number;
  handler: (a: {
    req: Request;
    principal: Principal;
    params: P extends ZodType ? z.infer<P> : Obj;
    query: Q extends ZodType ? z.infer<Q> : Obj;
    body: B extends ZodType ? z.infer<B> : undefined;
  }) => Promise<z.input<O>>;
  /**
   * For protocols with their own envelope (JSON-RPC for MCP): the validated output is sent as the
   * body as it is, and `null` means "accepted, no content" (202). Auth, rate limits, size caps and
   * strict input checks are the same as for every other route.
   */
  rawJson?: boolean;
  /**
   * The handler returns an async iterable of events instead of one value. Each event is checked with `output`,
   * then sent as one line of JSON (NDJSON). Anything thrown BEFORE the first event is an ordinary JSON error with
   * its real status (e.g. 409 "connect a provider"); after that, a failure becomes a final `{type:"error"}` line.
   * The request's abort signal ends the iteration.
   */
  stream?: boolean;
  /** Optional: set cookies etc. on the response. */
  respond?: (res: Response, data: z.output<O>) => Response;
}

const json = (status: number, payload: unknown, headers?: HeadersInit) =>
  new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

/**
 * The only way to build an API route. Order, always:
 * authenticate -> CSRF (cookie writes) -> rate limit -> validate params/query/body
 * (strict, size-capped) -> handler (which authorizes by owner-scoped lookups) -> shape output.
 * A test fails the build if any route file exports a handler that does not use this.
 */
export function defineRoute<P extends ZodType | undefined, Q extends ZodType | undefined, B extends ZodType | undefined, O extends ZodType>(
  spec: RouteSpec<P, Q, B, O>,
) {
  return async (req: Request, ctx: { params: Promise<Obj> }): Promise<Response> => {
    const rid = requestId(req.headers.get('x-request-id'), () => randomBytes(8).toString('hex'));
    const started = Date.now();
    let who_ = 'anonymous';
    const finish = (res: Response, code?: string): Response => {
      res.headers.set('x-request-id', rid);
      const status = res.status;
      logEvent(status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info', 'request', {
        rid, method: req.method, path: new URL(req.url).pathname.replace(/[A-Za-z0-9_-]{20,}/g, ':id'), status, ms: Date.now() - started, user: who_, code,
      });
      return res;
    };
    try {
      const write = req.method !== 'GET' && req.method !== 'HEAD';
      const principal: Principal = spec.auth === 'none' ? { id: 'anonymous', via: 'session' } : await authenticate(req);
      who_ = who(principal.id);
      if (spec.auth !== 'none' && write && principal.via === 'session') assertSameOrigin(req);
      enforceRate(spec.auth === 'none' ? (req.headers.get('x-forwarded-for') ?? 'anon') : principal.id, spec.rate ?? (write ? 'write' : 'read'));

      const parse = <T extends ZodType>(schema: T | undefined, value: unknown, where: string): unknown => {
        if (!schema) return Object.keys((value as Obj) ?? {}).length ? (() => { throw new AppError(422, 'unknown_field', `Unexpected ${where}`); })() : {};
        const r = schema.safeParse(value);
        if (!r.success) throw new AppError(422, 'invalid_input', `Invalid ${where}`, r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
        return r.data;
      };

      const params = parse(spec.params, await ctx.params, 'path parameters');
      const query = parse(spec.query, Object.fromEntries(new URL(req.url).searchParams), 'query');

      let body: unknown = undefined;
      if (spec.body) {
        const max = spec.maxBodyBytes ?? MAX_BODY_BYTES_DEFAULT;
        const declared = Number(req.headers.get('content-length') ?? 0);
        if (declared > max) throw tooLarge();
        const text = await req.text();
        if (Buffer.byteLength(text) > max) throw tooLarge();
        let raw: unknown;
        try { raw = JSON.parse(text); } catch { throw new AppError(400, 'invalid_json', 'Body must be JSON'); }
        body = parse(spec.body, raw, 'body');
      }

      const data = await spec.handler({ req, principal, params, query, body } as never);
      if (spec.stream) {
        const it = (data as unknown as AsyncIterable<unknown>)[Symbol.asyncIterator]();
        const first = await it.next();
        const enc = new TextEncoder();
        const line = (v: unknown) => enc.encode(`${JSON.stringify(v)}\n`);
        return finish(new Response(new ReadableStream<Uint8Array>({
          async start(c) {
            try {
              for (let r = first; !r.done; r = await it.next()) c.enqueue(line(spec.output.parse(r.value)));
            } catch (e) {
              const ae = e instanceof AppError ? e : null;
              if (!ae) console.error('[writepad] stream error:', e instanceof Error ? e.message : 'unknown');
              try { c.enqueue(line({ type: 'error', code: ae?.code ?? 'internal', message: ae?.message ?? 'Something went wrong' })); } catch { /* client gone */ }
            }
            try { c.close(); } catch { /* client gone */ }
          },
          cancel() { void it.return?.(undefined); },
        }), { status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } }));
      }
      const shaped = spec.output.parse(data); // strips fields the schema does not name; throws if the shape is wrong
      const res = spec.rawJson
        ? shaped === null ? new Response(null, { status: 202, headers: { 'cache-control': 'no-store' } }) : json(200, shaped)
        : json(200, { ok: true, data: shaped });
      return finish(spec.respond ? spec.respond(res, shaped) : res);
    } catch (e) {
      if (e instanceof AppError) {
        const retry = e.code === 'rate_limited' ? { 'retry-after': String((e.details as { retryAfterSec: number }).retryAfterSec) } : undefined;
        return finish(json(e.status, { ok: false, error: { code: e.code, message: e.message, details: e.details } }, retry), e.code);
      }
      if (e instanceof Error && /^Mongo(ServerSelection|Network|NotConnected|Topology)/.test(e.name)) {
        logEvent('error', 'storage_unavailable', { rid, error: e.name });
        return finish(json(503, { ok: false, error: { code: 'storage_unavailable', message: 'The service is temporarily unavailable. Try again in a moment.' } }, { 'retry-after': '5' }), 'storage_unavailable');
      }
      const id = randomBytes(6).toString('hex');
      logEvent('error', 'unhandled', { rid, ref: id, error: e instanceof Error ? e.name : 'unknown' });
      return finish(json(500, { ok: false, error: { code: 'internal', message: `Something went wrong (ref ${id})` } }), 'internal');
    }
  };
}
