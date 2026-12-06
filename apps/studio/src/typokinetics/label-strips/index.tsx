// label-strips: lines arrive as small label strips that slide in and write on word by word, the key word slammed in
// below as a big label cut out of a solid strip. No panel is filled behind the words: a strip is an outline, rules, corner
// ticks or tape, or the letters are cut out of it so the picture shows through them. Everything about what is where and
// when is in plan.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { hash, rng } from '../random';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, liveAt, plan, resolve, stripColourOf, type Label, type LabelState } from './plan';

/** The height of a capital H as a share of the size, read from the loaded font (the words sit centred on their capitals). */
const capHeightOf = (family: string, weight: number): number => {
  if (typeof document === 'undefined') return 0.7;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return 0.7;
  ctx.font = `${weight} 100px "${family}"`;
  const m = ctx.measureText('H');
  const h = m.actualBoundingBoxAscent / 100;
  return h > 0.3 && h < 1.2 ? h : 0.7;
};

/** The strip's outline: straight ends, or torn ones (their teeth from the plan). */
const stripPath = (lab: Label): string => {
  const { W, H } = lab;
  if (lab.edge !== 'torn') return `M0 0H${W}V${H}H0Z`;
  const ys = lab.teeth.left.map((_, i) => (i * H) / (lab.teeth.left.length - 1));
  const right = ys.map((y, i) => `L${(W - lab.teeth.right[i]).toFixed(2)} ${y.toFixed(2)}`).join('');
  const left = ys
    .map((y, i) => [lab.teeth.left[i], y] as const)
    .reverse()
    .map(([x, y]) => `L${x.toFixed(2)} ${y.toFixed(2)}`)
    .join('');
  return `M${lab.teeth.left[0].toFixed(2)} 0${right}${left}Z`;
};

/** The part of a label left by its tear: everything, or the part on one side of a ragged cut. */
const keepPath = (lab: Label, s: LabelState): string => {
  const { W, H } = lab;
  const r = rng(hash(`${lab.seed}|tear`));
  const ragged = (x: number) => Array.from({ length: 9 }, (_, i) => [x + (r() - 0.5) * 0.25 * H, -H + (i * 3 * H) / 8] as const);
  const L = s.keep[0] > 0 ? ragged(s.keep[0] * W) : [[-W, -H] as const, [-W, 2 * H] as const];
  const R = s.keep[1] < 1 ? ragged(s.keep[1] * W) : [[2 * W, -H] as const, [2 * W, 2 * H] as const];
  const pts = [...R, ...[...L].reverse()];
  return `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
};

const LabelView: React.FC<{
  lab: Label;
  s: LabelState;
  family: string;
  weight: number;
  cap: number;
  strip: string;
  word: string;
}> = ({ lab, s, family, weight, cap, strip: stripColour, word }) => {
  const strip = lab.tone === 'word' ? word : stripColour;
  const id = `ls${hash(lab.key)}`;
  const { W, H, size, padX, padY } = lab;
  // the words' baseline: their capitals centred on the text line
  const baseline = padY + size / 2 + (cap * size) / 2;
  const over = 0.12 * size;
  const texts = (fill: string) =>
    lab.words.map((w, i) =>
      s.reveal[i] > 0 ? (
        <text
          key={i}
          x={padX + w.x}
          y={baseline}
          clipPath={s.reveal[i] < 1 ? `url(#${id}-w${i})` : undefined}
          style={{ fontFamily: `"${family}", sans-serif`, fontWeight: weight, fontSize: size, whiteSpace: 'pre' }}
          fill={fill}
        >
          {w.text}
        </text>
      ) : null,
    );
  const sw = Math.max(1.5, 0.06 * (lab.big ? size * 0.5 : size));
  const shape = stripPath(lab);
  const tick = Math.min(0.45 * size, W / 4, H / 2);
  const r = rng(hash(`${lab.seed}|tape`));
  const tapeW = 0.75 * (lab.big ? size * 0.4 : size);
  const tapeX = lab.tapeEnd < 0 ? 0.1 * tapeW : W - 0.1 * tapeW;
  return (
    <div
      style={{
        position: 'absolute',
        left: lab.cx - W / 2,
        top: lab.cy - H / 2,
        width: W,
        height: H,
        transform: `translate(${s.dx.toFixed(2)}px, ${s.dy.toFixed(2)}px) rotate(${s.angle.toFixed(3)}deg) scale(${s.scale.toFixed(4)}, ${(s.scale * s.sy).toFixed(4)})`,
        transformOrigin: '50% 50%',
        opacity: s.opacity,
      }}
    >
      <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <defs>
          <clipPath id={`${id}-keep`}>
            <path d={keepPath(lab, s)} />
          </clipPath>
          {lab.words.map((w, i) =>
            s.reveal[i] > 0 && s.reveal[i] < 1 ? (
              <clipPath key={i} id={`${id}-w${i}`}>
                <rect x={padX + w.x - over} y={-H} width={Math.max(0, w.w * s.reveal[i] + over)} height={3 * H} />
              </clipPath>
            ) : null,
          )}
          {lab.look === 'knockout' && (
            <mask id={`${id}-ko`} maskUnits="userSpaceOnUse" x={-W} y={-H} width={3 * W} height={3 * H}>
              <rect x={-W} y={-H} width={3 * W} height={3 * H} fill="#fff" />
              {texts('#000')}
            </mask>
          )}
        </defs>
        <g clipPath={`url(#${id}-keep)`}>
          {lab.look === 'knockout' && <path d={shape} fill={strip} mask={`url(#${id}-ko)`} />}
          {lab.look === 'outline' && <path d={shape} fill="none" stroke={strip} strokeWidth={sw} strokeLinejoin="round" />}
          {lab.look === 'rules' && <path d={`M0 0H${W}M0 ${H}H${W}`} stroke={strip} strokeWidth={sw * 1.3} />}
          {lab.look === 'ticks' && (
            <path
              d={`M0 ${tick}V0H${tick}M${W - tick} 0H${W}V${tick}M${W} ${H - tick}V${H}H${W - tick}M${tick} ${H}H0V${H - tick}`}
              fill="none"
              stroke={strip}
              strokeWidth={sw * 1.3}
            />
          )}
          {lab.look !== 'knockout' && <g style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.55))' }}>{texts(lab.look === 'plain' ? strip : word)}</g>}
          {lab.edge === 'tape' && lab.look !== 'plain' && (
            <rect
              x={tapeX - tapeW / 2}
              y={-0.14 * H}
              width={tapeW}
              height={1.28 * H}
              fill="rgba(255,255,255,0.42)"
              transform={`rotate(${((r() - 0.5) * 18).toFixed(2)} ${tapeX.toFixed(2)} ${(H / 2).toFixed(2)})`}
            />
          )}
        </g>
      </svg>
    </div>
  );
};

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // both faces load once per page; the render waits for them before anything is measured
  const stripFont = loadGoogleFont(o.font, { weight: String(o.weight) });
  const bigFont = loadGoogleFont(o.bigFont, { weight: String(o.bigWeight) });
  const both = useMemo(() => Promise.all([stripFont.ready, bigFont.ready]), [stripFont, bigFont]);
  const ready = useFontsReady(both);
  const { fps } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            measure: (text, size) => measure(text, stripFont.family, size, 0, false, o.weight),
            measureBig: (text, size) => measure(text, bigFont.family, size, 0, false, o.bigWeight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, stripFont.family, bigFont.family],
  );
  const caps = useMemo(
    () => (ready ? { strip: capHeightOf(stripFont.family, o.weight), big: capHeightOf(bigFont.family, o.bigWeight) } : null),
    [ready, stripFont.family, bigFont.family, o.weight, o.bigWeight],
  );
  if (!p || !caps) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  const strip = stripColourOf(o, colours);
  const word = colours?.word ?? '#ffffff';
  return (
    <RegionClip region={region} edge={edgeOf(region, o)}>
      {live.map(({ unit, labels }) => (
        <React.Fragment key={unit.id}>
          {labels.map(({ label, state }) => (
            <LabelView
              key={label.key}
              lab={label}
              s={state}
              family={label.big ? bigFont.family : stripFont.family}
              weight={label.big ? o.bigWeight : o.weight}
              cap={label.big ? caps.big : caps.strip}
              strip={strip}
              word={word}
            />
          ))}
        </React.Fragment>
      ))}
    </RegionClip>
  );
};

export default { Scene, defaults: DEFAULTS } satisfies Typokinetic<Options>;
