import { NextRequest, NextResponse } from 'next/server';

/** An error a route answers with: words for the writer, and a stable code for Writepad. */
export class WritepadError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>): never => {
  throw new WritepadError(status, code, message, extra);
};

/** The signed-in account (the middleware puts it in `x-client-id`), or a 401. */
export function clientIdOf(req: NextRequest): string {
  const id = req.headers.get('x-client-id');
  if (!id) fail(401, 'not_signed_in', 'Sign in to MediaMake first');
  return id as string;
}

/** The request's JSON body as an object, or a 400. */
export async function body(req: NextRequest): Promise<Record<string, unknown>> {
  const value = await req.json().catch(() => null);
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'bad_request', 'The request must be a JSON object');
  return value as Record<string, unknown>;
}

/** Runs a route: its answer as JSON, its WritepadError as `{ error, code }`, anything else as a 500. */
export async function answer(run: () => Promise<unknown>, status = 200): Promise<NextResponse> {
  try {
    return NextResponse.json(await run(), { status });
  } catch (e) {
    if (e instanceof WritepadError) return NextResponse.json({ error: e.message, code: e.code, ...e.extra }, { status: e.status });
    console.error('[writepad]', e);
    return NextResponse.json({ error: 'Something went wrong on MediaMake. Try again in a minute.', code: 'server_error' }, { status: 500 });
  }
}
