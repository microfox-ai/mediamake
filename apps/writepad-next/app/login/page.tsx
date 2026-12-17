'use client';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/Logo';
import { api } from '@/lib/client/api';
import { withBase } from '@/lib/client/base';
import { Button, ErrorText, Input } from '@/components/ui';

const REASONS: Record<string, string> = {
  denied: 'Sign-in was cancelled.',
  missing_or_expired_state: 'That sign-in took too long or was opened in another browser. Please try again.',
  not_allowed: 'This MediaMake account does not have access to Writepad.',
  provider_unreachable: 'MediaMake could not be reached. Please try again in a moment.',
};
const reasonText = (r: string) => REASONS[r] ?? 'Sign-in did not work. Please try again.';

export default function Login() {
  const [providers, setProviders] = useState<{ dev: boolean; mediamake: boolean; session?: boolean } | null>(null);
  const [user, setUser] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get('error');
    if (reason) setErr(reasonText(reason));
    api<{ dev: boolean; mediamake: boolean; session?: boolean }>('GET', '/api/auth/providers').then((p) => { if (p.session) window.location.replace('/login?redirectTo=' + encodeURIComponent(withBase('/'))); else setProviders(p); }, () => setProviders({ dev: false, mediamake: false }));
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('POST', '/api/auth/dev-login', { user }); window.location.href = withBase('/'); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="wp-fade w-full max-w-sm rounded-xl border border-line bg-panel p-7 [box-shadow:var(--shadow-pop)]">
        <div className="mb-5"><Logo size={36} /><h1 className="sr-only">Writepad</h1><p className="mt-2 text-xs text-mute">Write anything, in Markdown.</p></div>
        {providers?.mediamake && (
          <div className="mb-4">
            <a href={withBase('/api/auth/mediamake/start')} className="inline-flex w-full items-center justify-center rounded-md bg-accent px-3 py-2 text-sm font-medium text-[var(--accent-ink)] transition hover:brightness-110">Sign in with MediaMake</a>
            <p className="mt-2 text-xs text-mute">You will be sent to MediaMake to sign in. Writepad only learns which account you are; it does not keep MediaMake access.</p>
          </div>
        )}
        {providers?.dev && (
          <>
            <p className="mb-4 text-sm text-mute">Development sign-in. Pick any name; each name is a separate account with its own projects.</p>
            <p className="mb-4 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">Development only. This form does not exist in production builds, where MediaMake sign-in is used.</p>
            <form onSubmit={submit}>
              <Input autoFocus aria-label="Name" placeholder="e.g. alice" value={user} onChange={(e) => setUser(e.target.value)} />
              <Button variant="primary" className="mt-4 w-full justify-center" disabled={busy || !user.trim()}>Sign in</Button>
            </form>
          </>
        )}
        {providers && !providers.dev && !providers.mediamake && !providers.session && <p className="text-sm text-mute">Sign-in is not configured on this server.</p>}
        <ErrorText>{err}</ErrorText>
      </div>
    </main>
  );
}
