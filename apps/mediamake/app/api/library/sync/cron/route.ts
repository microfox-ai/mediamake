import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { autoDue } from '@/lib/cloud-library/link-auto';
import { autoSync, type AutoRan } from '@/lib/cloud-library/link-server';
import { libraryDB } from '@/lib/cloud-library/store';

/**
 * The schedule behind "sync by itself" (docs/library.md › Syncing store links › By itself). Vercel
 * calls it every hour (vercel.json › crons) with `Authorization: Bearer <CRON_SECRET>`; nobody is
 * signed in, so the middleware leaves this route alone and it checks the secret itself. It never
 * reads x-client-id: each collection is synced for the person who switched its sync on, checked
 * again on every run (lib/cloud-library/link-server › autoSync).
 *
 * GET → { due, ran: [{ space, collection, ran, links?, songs?, note? }], waiting }
 *
 * The collections that are due (once a day or once a week, as each is set) are synced one after
 * another, the one that waited longest first, for as long as the call has time: the rest are
 * reached an hour later. Without CRON_SECRET nothing runs, and the Config tab says so.
 */
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

function allowed(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: 'The schedule is not set up on this deployment (CRON_SECRET)' }, { status: 503 });
  if (!allowed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const started = Date.now();
  try {
    const due = (await libraryDB.autoList()).filter(item => autoDue(item.autoSync, started)).sort((a, b) => (a.autoSync.lastAt ?? '').localeCompare(b.autoSync.lastAt ?? ''));
    const ran: AutoRan[] = [];
    for (const item of due) {
      // a sync that asks Claude can take three minutes: one is started only while there is time to end it
      if (Date.now() - started > 120_000) break;
      ran.push(await autoSync(item.space, item.slug, Math.min(Date.now() + 150_000, started + 180_000)));
    }
    return NextResponse.json({ due: due.length, ran, waiting: due.length - ran.length });
  } catch (error) {
    console.error('[library] The sync schedule failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not run the schedule' }, { status: 503 });
  }
}
