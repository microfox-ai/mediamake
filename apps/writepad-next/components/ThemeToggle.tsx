'use client';
import { Monitor, Moon, Sun } from 'lucide-react';
import { THEMES, useTheme, type ThemePref } from '@/lib/client/theme';
import { cx } from './ui';

const ICON: Record<ThemePref, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

/** Light, Dark or System: three buttons, the active one pressed. The choice is remembered on this device. */
export function ThemeToggle({ className }: { className?: string }) {
  const { pref, setPref } = useTheme();
  return (
    <div role="group" aria-label="Theme" data-testid="theme-toggle" className={cx('inline-flex rounded-lg border border-line bg-bg p-0.5', className)}>
      {THEMES.map((t) => {
        const Icon = ICON[t.id]; const on = pref === t.id;
        return (
          <button key={t.id} type="button" aria-pressed={on} aria-label={`${t.label} theme`} data-tip={`${t.label} theme`} data-theme-option={t.id} onClick={() => setPref(t.id)}
            className={cx('grid h-6 w-6 place-items-center rounded-md transition-colors', on ? 'bg-panel2 text-ink shadow-sm ring-1 ring-line' : 'text-mute hover:text-ink')}><Icon size={13} /></button>
        );
      })}
    </div>
  );
}
