'use client';
import { LogOut, PenLine, Settings } from 'lucide-react';
import Link from 'next/link';
import { signOut, useUser } from '@/lib/client/use-user';

export function Header({ children }: { children?: React.ReactNode }) {
  const me = useUser();
  return (
    <header className="flex h-14 items-center gap-3 border-b border-line bg-panel px-4">
      <Link href="/" className="flex items-center gap-2 font-semibold"><PenLine size={20} className="text-accent" /> Writepad</Link>
      {children}
      <div className="ml-auto flex items-center gap-3 text-sm text-mute">
        <Link href="/settings" className="flex items-center gap-1 hover:text-ink"><Settings size={15} /> Settings</Link>
        {me && <span className="rounded-full border border-line px-2 py-0.5 text-xs text-ink" title="Signed in">{me.id}</span>}
        {me && <button onClick={signOut} className="flex items-center gap-1 hover:text-ink" aria-label="Sign out"><LogOut size={15} /></button>}
      </div>
    </header>
  );
}
