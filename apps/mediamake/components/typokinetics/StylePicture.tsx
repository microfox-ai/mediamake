'use client';

import { Component, memo, useEffect, useMemo } from 'react';
import { Player, Thumbnail, type ErrorFallback } from '@remotion/player';
import { cardDuration, stillFrame } from '@/lib/typokinetics/card-frames';
import { styleRef, type Faces, type Look } from '@/lib/typokinetics/catalog';
import { bareManifest, lastEnd, linesFromText, type Line } from '@/lib/typokinetics/lines';
import { scoreEdits, type Preview } from '@/lib/typokinetics/preview';
import { changedValues } from '@/lib/typokinetics/settings';
import { emptyEdits } from '@/lib/remotion-editor/types';
import { failCard, useCountAlive, useSampleLines, type Slot } from './live-cards';
import { useSelector } from './selector-store';

/*
 * A look drawn by one of the shelf's styles (every word effect, and the layouts that are whole
 * styles): the style itself, live, over its own sample lines or the words the person typed, in its own
 * font or the one the page is tried in, with the settings the person changed on it. A still, or the
 * lines playing.
 */

/** Catches a style that throws while it draws, so only its own picture shows it. */
class Boundary extends Component<{ id: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    failCard(this.props.id, error.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** What the player shows for an error: nothing; the card says it. */
function Failed({ id, error }: { id: string; error: Error }) {
  useEffect(() => failCard(id, error.message), [id, error]);
  return null;
}

type LiveProps = {
  component: React.ComponentType<Record<string, unknown>>;
  inputProps: Record<string, unknown>;
  durationInFrames: number;
  still: number;
  fps: number;
  width: number;
  height: number;
  errorFallback: ErrorFallback;
};

/** One still of the style: its first line, landed. */
function LiveStill({ component, inputProps, durationInFrames, fps, width, height, errorFallback, still }: LiveProps) {
  useCountAlive('stills');
  return (
    <Thumbnail
      component={component}
      inputProps={inputProps}
      frameToDisplay={still}
      durationInFrames={durationInFrames}
      fps={fps}
      compositionWidth={width}
      compositionHeight={height}
      errorFallback={errorFallback}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

/** The style playing its lines, silent and looped. */
function LivePlayer({ component, inputProps, durationInFrames, fps, width, height, errorFallback }: LiveProps) {
  useCountAlive('players');
  return (
    <Player
      component={component}
      inputProps={inputProps}
      durationInFrames={durationInFrames}
      fps={fps}
      compositionWidth={width}
      compositionHeight={height}
      errorFallback={errorFallback}
      style={{ width: '100%', height: '100%' }}
      acknowledgeRemotionLicense
      autoPlay
      loop
      initiallyMuted
      controls={false}
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
    />
  );
}

const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The lines with every word a line of its own: what a style that sets whole lines is given to show its effect a word
 * a screen. `hero`: every word is marked as a hero word, for a style whose effect is its hero word's.
 */
const aWordALine = (lines: Line[], hero: boolean): Line[] =>
  lines.flatMap(line =>
    (line.words.length ? line.words : [{ text: line.text, start: line.start, end: line.end }]).map((word, i) => ({
      id: `${line.id}.${i}`,
      text: word.text,
      start: word.start,
      end: word.end,
      words: [word],
      ...(hero && { metadata: { htmlText: `<b>${escaped(word.text)}</b>` } }),
    })),
  );

/** The lines a style is drawn over: the typed words when there are some, else its own sample (null while that loads). */
function useStyleLines(id: string, active: boolean): Line[] | null {
  const engine = useSelector(s => s.engine);
  const words = useSelector(s => s.words);
  const typed = useMemo(() => {
    const lines = linesFromText(words);
    return lines.length ? lines : null;
  }, [words]);
  const sample = useSampleLines(engine, id, active && !typed);
  return typed ?? sample;
}

function LiveFrame({ look, slot, preview, lines, faces }: { look: Look; slot: Exclude<Slot, 'none'>; preview: Preview; lines: Line[]; faces?: Faces }) {
  const tried = useSelector(s => s.font);
  // a font mix's faces (the cart's preview) come before the font the page is tried in
  const font = faces ?? tried;
  const values = useSelector(s => s.settings[look.key]);
  const id = look.style!;
  const live = useMemo(
    () =>
      ({
        component: preview.Video,
        inputProps: {
          manifest: bareManifest({ slug: `card-${id}`, title: id, lines, duration: lastEnd(lines), audio: '' }),
          edits: { ...emptyEdits(), props: scoreEdits(preview, { default: styleRef(look, font, changedValues(look, values)) }).props },
        },
        durationInFrames: cardDuration(lines, preview.fps),
        still: stillFrame(lines, preview.fps),
        fps: preview.fps,
        width: preview.width,
        height: preview.height,
        errorFallback: (({ error }) => <Failed id={id} error={error} />) as ErrorFallback,
      }) satisfies LiveProps,
    [preview, lines, id, look, font, values],
  );
  return slot === 'player' ? <LivePlayer {...live} /> : <LiveStill {...live} />;
}

/** The style over whatever is under it (the card's placeholder); nothing until the preview and the lines are ready, or with no frame to draw in. `faces`: a font mix's faces to draw it in. */
export const StylePicture = memo(function StylePicture({ look, slot, faces }: { look: Look; slot: Slot; faces?: Faces }) {
  const preview = useSelector(s => s.cards);
  const read = useStyleLines(look.style!, slot !== 'none' && !!preview);
  const lines = useMemo(() => (read && look.aWordAScreen ? aWordALine(read, look.aWordAScreen === 'hero') : read), [read, look.aWordAScreen]);
  if (!preview || !lines || slot === 'none') return null;
  // everything made from the style's own data is made inside its boundary, so a bad sample hurts only this picture
  return (
    <div className="absolute inset-0">
      <Boundary id={look.style!}>
        <LiveFrame look={look} slot={slot} preview={preview} lines={lines} faces={faces} />
      </Boundary>
    </div>
  );
});
