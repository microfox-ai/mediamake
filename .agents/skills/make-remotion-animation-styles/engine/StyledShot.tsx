/**
 * One shot, many styles (make-remotion-animation-styles). The shot is drawn on a canvas by whichever
 * style the render names: `mm render <slug> --look=<style id>` writes that style's clip, and
 * `--look=a,b,c,d` puts four on one grid. With no look named (the editor, mm stills) it draws `show`,
 * the style being worked on.
 *
 * The split that keeps every style the same moment:
 *   pose(t)   the shot: where everything is and how it is bent at second t. No colour, no texture.
 *   a style   the paint: how that pose is drawn. No timing, no positions of its own.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, getInputProps, useCurrentFrame, useVideoConfig } from 'remotion';
import { defineProject, layer, type ProjectDefinition, type SceneComponent } from '@mediamake/engine';
import { drawSafeZone, stepped } from './draw';

export type ShotFrame = {
  /** the second this frame is drawn at: held on drawings when the style has a `step` */
  t: number;
  /** the frame's real second, never held: for the few things that stay smooth in a stepped style (a lamp's flicker) */
  time: number;
  /** which drawing this is in a stepped style (the frame number in a smooth one): a seed for per-drawing wobble */
  drawing: number;
  width: number;
  height: number;
  fps: number;
  /** the shot's length in seconds */
  duration: number;
};

export type ShotStyle<S> = {
  /** the look's id, as `mm render --look=<id>` takes it: letters, digits, - _ . */
  id: string;
  /** its name as a person reads it (a reel's list, a card's label) */
  name: string;
  /** drawings a second for a style that moves on steps (12 for stop motion, 8 for a wobbling hand line); leave out for smooth */
  step?: number;
  /** what must load before the first frame: the fonts it writes with, a picture it uses */
  ready?: () => Promise<unknown>;
  /** paints the pose. Everything it draws comes from `shot` and `frame`; chance comes from rng (./draw). */
  draw: (ctx: CanvasRenderingContext2D, shot: S, frame: ShotFrame) => void;
};

export type StyledShotOptions<S> = {
  /** the shot: everything's place and bend at second t, the same for every style */
  pose: (t: number) => S;
  styles: ShotStyle<S>[];
  /** the style drawn when no look is named: the one being worked on. Default: the first. */
  show?: string;
  /** draws the text-safe zone over the frame, while checking where words sit. Never in a final render. */
  guides?: boolean;
};

const pick = <S,>(styles: ShotStyle<S>[], show?: string): ShotStyle<S> => {
  if (!styles.length) throw new Error('This shot has no styles yet: give styledShot at least one.');
  const look = (getInputProps() as { look?: unknown }).look;
  const want = typeof look === 'string' && look ? look : show;
  if (!want) return styles[0];
  const found = styles.find(s => s.id === want);
  if (!found) throw new Error(`No style "${want}". This shot has: ${styles.map(s => s.id).join(', ')}`);
  return found;
};

/** The shot as a scene, for a project that places it among other layers. */
export const shotScene = <S,>(o: StyledShotOptions<S>): SceneComponent => {
  const StyledShot: SceneComponent = () => {
    const frame = useCurrentFrame();
    const { fps, width, height, durationInFrames } = useVideoConfig();
    const canvas = useRef<HTMLCanvasElement>(null);
    const [style] = useState(() => pick(o.styles, o.show));
    const [ready, setReady] = useState(!style.ready);
    const [loading] = useState(() => (style.ready ? delayRender(`Loading the ${style.name} style`) : null));

    useEffect(() => {
      if (!style.ready) return;
      let alive = true;
      style.ready().then(
        () => alive && setReady(true),
        err => cancelRender(err),
      );
      return () => {
        alive = false;
      };
    }, [style]);

    useLayoutEffect(() => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx || !ready) return;
      const time = frame / fps;
      const t = style.step ? stepped(time, style.step) : time;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      style.draw(ctx, o.pose(t), {
        t,
        time,
        drawing: style.step ? Math.floor(time * style.step + 1e-6) : frame,
        width,
        height,
        fps,
        duration: durationInFrames / fps,
      });
      ctx.restore();
      if (o.guides) drawSafeZone(ctx, width, height);
    }, [frame, fps, width, height, durationInFrames, ready, style]);

    // after the first painted frame, so a render never captures an empty canvas
    useEffect(() => {
      if (ready && loading !== null) continueRender(loading);
    }, [ready, loading]);

    return (
      <AbsoluteFill style={{ backgroundColor: '#000' }}>
        <canvas ref={canvas} width={width} height={height} style={{ width: '100%', height: '100%' }} />
      </AbsoluteFill>
    );
  };
  return StyledShot;
};

/**
 * A project that is one styled shot, its whole length. 1080×1920 at 30 fps unless told otherwise.
 *
 *   export default styledShot({ id: '<slug>', pose, styles: [inkWash, anime], show: 'ink-wash' });
 */
export const styledShot = <S,>(
  o: StyledShotOptions<S> & { id: string; fps?: number; width?: number; height?: number },
): ProjectDefinition =>
  defineProject({
    id: o.id,
    fps: o.fps ?? 30,
    width: o.width ?? 1080,
    height: o.height ?? 1920,
    layers: [layer({ scene: shotScene(o), at: 'all', name: 'styled shot' })],
  });
