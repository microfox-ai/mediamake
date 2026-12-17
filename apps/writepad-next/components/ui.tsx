'use client';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' | 'danger'; size?: 'sm' | 'md' };
export function Button({ variant = 'default', size = 'md', className, ...p }: BtnProps) {
  const v = {
    default: 'bg-panel border border-line text-ink shadow-[0_1px_0_rgba(60,40,10,.05)] hover:bg-panel2 hover:border-line2',
    primary: 'bg-accent border border-black/10 text-[var(--accent-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,.22),0_1px_1px_rgba(0,0,0,.12)] hover:brightness-110 active:brightness-95',
    ghost: 'bg-transparent hover:bg-hover text-mute hover:text-ink border border-transparent',
    danger: 'bg-panel border border-line text-bad hover:bg-bad hover:text-white hover:border-bad',
  }[variant];
  return <button {...p} className={cx('inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium transition-[background-color,border-color,color,filter] duration-100', size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-[13px]', v, className)} />;
}

const field = 'w-full rounded-md bg-bg border border-line px-3 py-1.5 text-[13px] text-ink placeholder:text-faint outline-none transition-[border-color,box-shadow] duration-100 hover:border-line2 focus:border-accent focus:ring-2 focus:ring-accent/25';
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, p.className)} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, p.className)} />;
export const Badge = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'accent' | 'ok' | 'warn' }) => (
  <span className={cx('inline-flex items-center whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-medium leading-4', tone === 'muted' && 'border-line text-mute', tone === 'accent' && 'border-accent/40 bg-soft text-accent', tone === 'ok' && 'border-ok/40 bg-ok/10 text-ok2', tone === 'warn' && 'border-warn/50 bg-warn/10 text-warn')}>{children}</span>
);
export const Kbd = ({ children }: { children: React.ReactNode }) => <kbd className="wp-kbd">{children}</kbd>;
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx('wp-skel', className)} />;

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    // a text field first (so typing works at once), else the first button; the Close button comes first in the DOM and must not win
    (ref.current?.querySelector<HTMLElement>('input:not([type=radio]):not([type=checkbox]),textarea,select') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus();
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--scrim)] p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-label={title} className={cx('wp-fade mx-auto mb-8 mt-[8vh] w-full rounded-xl border border-line bg-panel [box-shadow:var(--shadow-pop)]', wide ? 'max-w-2xl' : 'max-w-md')}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded p-1 text-mute hover:bg-hover hover:text-ink"><X size={16} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export const ErrorText = ({ children }: { children?: React.ReactNode }) => (children ? <p role="alert" className="mt-2 text-xs text-bad">{children}</p> : null);

export const Spinner = () => <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-mute border-t-transparent" />;
