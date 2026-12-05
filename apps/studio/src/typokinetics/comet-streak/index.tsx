// A screen a line, centred in the region. Each word strikes in as it is sung: it lands from a little bigger and
// blurred, with two zoom ghosts collapsing into it and a small jolt of the row. The hero words (the <b> of the
// line's htmlText; a run of them is one hero) are shot in by a comet of light instead (CometHero). The screen cuts
// to the next as it comes, and empties over a music-only gap.
import React, { useMemo } from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import { getAvailableFonts } from '@remotion/google-fonts';
import { useHit, useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import type { Typokinetic, TypokineticProps } from '../types';
import { CometHero } from './CometHero';
import { COMET_DEFAULTS, DEFAULT_FONT, cometHits, edgeMargin, cometOptions, cometTimes, fontName, hash, planScreens, rng, type CometOptions } from './timing';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k), 3);

const loads = new Map<string, Promise<string>>();
const families = new Map<string, string>();

/** Loads a Google font by its mediamake name ('RacingSansOne', 'SairaExtraCondensed:900'); resolves to its CSS family. */
const loadFont = (name: string): Promise<string> => {
  let p = loads.get(name);
  if (!p) {
    const { importName, weight, style } = fontName(name);
    const entry = getAvailableFonts().find(f => f.importName === importName);
    const load: Promise<string> = entry
      ? entry
          .load()
          .then(mod => {
            const info = mod.getInfo();
            const weights = Object.keys(info.fonts[style] ?? {});
            const w = weight && weights.includes(String(weight)) ? String(weight) : weights.includes('400') ? '400' : weights[0];
            const subsets = info.subsets.includes('latin') ? ['latin'] : info.subsets.slice(0, 1);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const loaded = (mod.loadFont as any)(style, { weights: [w], subsets, ignoreTooManyRequestsWarning: true });
            return loaded.waitUntilDone().then(() => loaded.fontFamily as string);
          })
          .catch(() => importName)
      : Promise.resolve(importName);
    p = load.then(family => {
      families.set(name, family);
      return family;
    });
    loads.set(name, p);
  }
  return p;
};

/** Where the baseline sits in a line-height-1 box, as a share of the font size (from the font's own ascent and descent). */
const baselineOf = (family: string, weight?: number): number => {
  if (typeof document === 'undefined') return 0.8;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return 0.8;
  ctx.font = `${weight ? `${weight} ` : ''}100px "${family}"`;
  const m = ctx.measureText('H');
  if (!m.fontBoundingBoxAscent) return 0.8;
  return (1 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 100) / 2;
};

const Scene: React.FC<TypokineticProps<CometOptions>> = ({ lines, region, fonts, colours, options }) => {
  const { width: frameW, height: frameH } = useVideoConfig();
  const optionsKey = JSON.stringify(options);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => cometOptions(options), [optionsKey]);
  const name = o.font ?? fonts?.highlight.font ?? DEFAULT_FONT;
  const ready = useFontsReady(loadFont(name));
  const family = families.get(name) ?? fontName(name).importName;
  const weight = fontName(name).weight;
  const t = useSongTime();
  const kick = useHit('kick', 8);
  const { speed, approach, settle } = o.comet;
  const palette = {
    ...o.colours!,
    ...(colours && { word: colours.word, hero: colours.hero, glow: colours.accent ?? o.colours!.glow }),
  };
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;

  const screens = useMemo(
    () => (ready ? planScreens(lines, region, o, (text, size) => measure(text, family, size, 0, false, weight)) : []),
    [ready, lines, region.x, region.y, region.width, region.height, o, family, weight],
  );
  const baseline = useMemo(() => (ready ? baselineOf(family, weight) : 0.8), [ready, family, weight]);

  if (!ready) return null;
  const live = screens.filter(s => t >= s.appear && t < s.leave + s.fadeOut);
  if (!live.length) return null;

  // the type, its comets and their light stay inside the region, fading out across its edge margin (where no word
  // sits) instead of stopping at a straight edge
  const edge = edgeMargin(region, o);
  const fade = (to: string) => `linear-gradient(${to}, transparent 0, #000 ${edge}px, #000 calc(100% - ${edge}px), transparent 100%)`;
  const mask = `${fade('to right')}, ${fade('to bottom')}`;
  return (
    <div
      style={{
        position: 'absolute',
        left: region.x,
        top: region.y,
        width: region.width,
        height: region.height,
        overflow: 'hidden',
        WebkitMaskImage: mask,
        WebkitMaskComposite: 'source-in',
        maskImage: mask,
        maskComposite: 'intersect',
      }}
    >
      {/* drawn in frame coordinates */}
      <div style={{ position: 'absolute', left: -region.x, top: -region.y, width: frameW, height: frameH }}>
        {live.map(s => {
          const out = t >= s.leave ? clamp(1 - (t - s.leave) / s.fadeOut) : 1;
          // the row jolts a little as each word lands
          let jx = 0;
          let jy = 0;
          for (const u of s.units) {
            const land = u.hero ? cometTimes(u, speed, approach, settle).atRight : u.start + 0.06;
            const age = t - land;
            if (age >= 0 && age < 0.12) {
              const amp = (u.hero ? 7 : 4) * (1 - age / 0.12);
              const r = rng(hash(`${s.id}${u.text}`) + Math.floor(age * 60));
              jx += (r() - 0.5) * 2 * amp;
              jy += (r() - 0.5) * 2 * amp * 0.6;
            }
          }
          const pulse = 1 + 0.012 * kick;
          return (
            <AbsoluteFill
              key={s.id}
              style={{ opacity: out, transform: `translate(${jx.toFixed(2)}px, ${jy.toFixed(2)}px) scale(${pulse})`, transformOrigin: `${cx}px ${cy}px` }}
            >
              {s.units.map((u, i) => {
                if (u.hero)
                  return (
                    <CometHero
                      key={i}
                      text={u.text}
                      x={u.x}
                      baseline={u.baseline}
                      size={u.size}
                      family={family}
                      start={u.start}
                      end={s.leave}
                      t={t}
                      colours={{ word: palette.word, hero: palette.hero, accent: palette.glow }}
                      options={{ ...o, colours: palette, font: name, seed: `${s.id}-${i}` }}
                    />
                  );
                // the strike: in from 1.14 × and a blur (more and it runs into the word before it), two zoom ghosts collapsing into it
                const age = t - (u.start - 0.04);
                if (age < 0) return null;
                const e = easeOut(age / 0.11);
                const word = (scale: number, opacity: number, blur: number, k: number) => (
                  <div
                    key={k}
                    style={{
                      position: 'absolute',
                      left: u.x,
                      top: u.baseline - baseline * u.size,
                      width: u.width,
                      fontFamily: family,
                      fontWeight: weight,
                      fontSize: u.size,
                      lineHeight: 1,
                      whiteSpace: 'pre',
                      color: palette.word,
                      opacity,
                      transform: `scale(${scale})`,
                      transformOrigin: '50% 62%',
                      filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : undefined,
                    }}
                  >
                    {u.text}
                  </div>
                );
                return (
                  <div key={i}>
                    {e < 1 && word(1 + 0.6 * (1 - e), 0.12 * (1 - e), 3, 1)}
                    {e < 1 && word(1 + 0.3 * (1 - e), 0.24 * (1 - e), 2, 2)}
                    {word(1.14 - 0.14 * e, clamp(age / 0.04), 5 * (1 - e), 0)}
                  </div>
                );
              })}
            </AbsoluteFill>
          );
        })}
      </div>
    </div>
  );
};

export default { Scene, defaults: COMET_DEFAULTS, hits: cometHits, parts: { heroEffect: CometHero } } satisfies Typokinetic<CometOptions>;
