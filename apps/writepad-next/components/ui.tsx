'use client';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' | 'danger'; size?: 'sm' | 'md' };
export function Button({ variant = 'default', size = 'md', className, ...p }: BtnProps) {
  const v = {
    default: 'bg-panel2 border border-line hover:bg-[#262c36] text-ink',
    primary: 'bg-ok border border-[rgba(240,246,252,.1)] hover:bg-ok2 text-white',
    ghost: 'bg-transparent hover:bg-panel2 text-mute hover:text-ink border border-transparent',
    danger: 'bg-panel2 border border-line text-bad hover:bg-bad hover:text-white',
  }[variant];
  return <button {...p} className={cx('inline-flex items-center gap-1.5 rounded-md font-medium transition-colors', size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm', v, className)} />;
}

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={cx('w-full rounded-md bg-bg2 border border-line px-3 py-1.5 text-sm text-ink placeholder:text-[#5b6572] focus:border-accent outline-none', p.className)} />
);
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cx('w-full rounded-md bg-bg2 border border-line px-3 py-1.5 text-sm text-ink placeholder:text-[#5b6572] focus:border-accent outline-none', p.className)} />
);
export const Badge = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'accent' | 'ok' | 'warn' }) => (
  <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]', tone === 'muted' && 'border-line text-mute', tone === 'accent' && 'border-accent/50 text-accent', tone === 'ok' && 'border-ok/60 text-ok2', tone === 'warn' && 'border-warn/60 text-warn')}>{children}</span>
);

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    ref.current?.querySelector<HTMLElement>('input,textarea,button')?.focus();
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-label={title} className={cx('w-full rounded-xl border border-line bg-panel shadow-2xl', wide ? 'max-w-2xl' : 'max-w-md')}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="text-mute hover:text-ink"><X size={16} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export const ErrorText = ({ children }: { children?: React.ReactNode }) => (children ? <p role="alert" className="mt-2 text-xs text-bad">{children}</p> : null);

export const Spinner = () => <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-mute border-t-transparent" />;
