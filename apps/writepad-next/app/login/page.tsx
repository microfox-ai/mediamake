'use client';
import { useState } from 'react';
import { PenLine } from 'lucide-react';
import { api } from '@/lib/client/api';
import { Button, ErrorText, Input } from '@/components/ui';

export default function Login() {
  const [user, setUser] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('POST', '/api/auth/dev-login', { user }); window.location.href = '/'; }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-sm rounded-xl border border-line bg-panel p-6">
        <div className="mb-5 flex items-center gap-2"><PenLine className="text-accent" /><h1 className="text-lg font-semibold">Writepad</h1></div>
        <p className="mb-4 text-sm text-mute">Development sign-in. Pick any name; each name is a separate account with its own projects.</p>
        <p className="mb-4 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">Development only. This form does not exist in production builds, where MediaMake sign-in is used.</p>
        <form onSubmit={submit}>
          <Input autoFocus aria-label="Name" placeholder="e.g. alice" value={user} onChange={(e) => setUser(e.target.value)} />
          <ErrorText>{err}</ErrorText>
          <Button variant="primary" className="mt-4 w-full justify-center" disabled={busy || !user.trim()}>Sign in</Button>
        </form>
      </div>
    </main>
  );
}
