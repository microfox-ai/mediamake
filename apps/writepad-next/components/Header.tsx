'use client';
import { LogOut, Settings } from 'lucide-react';
import { Logo } from './Logo';
import Link from 'next/link';
import { signOut, useUser } from '@/lib/client/use-user';
import { INTEGRATED } from '@/lib/client/base';
import { ThemeToggle } from './ThemeToggle';

/** The top bar of the repository-style pages: brand, where you are (children), then theme, settings and you. */
export function Header({ children }: { children?: React.ReactNode }) {
  const me = useUser();
  const name = me ? (me.label ?? me.id) : '';
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-line bg-chrome/95 px-4 backdrop-blur">
      <Link href="/" className="flex items-center gap-2.5 rounded-md font-semibold tracking-[-.02em]" aria-label="Writepad home">
        <Logo size={26} />
      </Link>
      {children && <div className="flex min-w-0 items-center gap-2 text-sm">{children}</div>}
      <div className="ml-auto flex items-center gap-2 text-sm text-mute">
        <ThemeToggle />
        <Link href="/settings" className="flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-hover hover:text-ink"><Settings size={15} /><span className="max-sm:sr-only">Settings</span></Link>
        {INTEGRATED && <a href="/app" className="rounded-md px-2 py-1 hover:bg-hover hover:text-ink">MediaMake</a>}
        {me && (
          <span className="flex items-center gap-2 text-ink" title={`Signed in as ${name}`}>
            <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-soft font-serif text-[13px] font-semibold uppercase text-accent ring-1 ring-accent/30">{name.replace(/^mm_/, '').slice(0, 1) || '?'}</span>
            <span className="max-w-[9rem] truncate text-xs max-md:hidden">{name}</span>
          </span>
        )}
        {me && !INTEGRATED && <button onClick={signOut} className="rounded-md p-1.5 hover:bg-hover hover:text-ink" aria-label="Sign out" title="Sign out"><LogOut size={15} /></button>}
      </div>
    </header>
  );
}
