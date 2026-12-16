export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'AppError';
  }
}
export const unauthorized = (m = 'Sign in required') => new AppError(401, 'unauthorized', m);
export const forbidden = (m = 'Not allowed') => new AppError(403, 'forbidden', m);
/** Also used for "exists but belongs to someone else": the caller learns nothing. */
export const notFound = (what = 'Not found') => new AppError(404, 'not_found', what);
export const conflict = (code: string, m: string, details?: unknown) => new AppError(409, code, m, details);
export const invalid = (code: string, m: string, details?: unknown) => new AppError(422, code, m, details);
export const tooLarge = (m = 'Too large') => new AppError(413, 'too_large', m);
export const rateLimited = (retryAfterSec: number) => new AppError(429, 'rate_limited', 'Too many requests', { retryAfterSec });
