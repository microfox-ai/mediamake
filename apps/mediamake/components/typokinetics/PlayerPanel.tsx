'use client';

import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { LoaderIcon, PauseIcon, PlayIcon, TriangleAlertIcon, Volume2Icon, VolumeXIcon } from 'lucide-react';
import { Hint, isTextField } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { clockOf } from '@/lib/typokinetics/pick';
import {
  bandsOf,
  cueStart,
  focusOrigin,
  framesOf,
  loopTarget,
  loopWindow,
  nextStart,
  overlayOpen,
  prevStart,
  sampleScore,
  secondsOf,
  sectionSpans,
  spaceActs,
  stepFrame,
  styleAt,
  type Band,
  type Focused,
  type Loop,
  type Span,
} from '@/lib/typokinetics/playhead';
import { scoreEdits } from '@/lib/typokinetics/preview';
import { playable, styleOf } from '@/lib/typokinetics/score';
import { cardOf, shelf as shelfCards } from '@/lib/typokinetics/shelf';
import { withoutLinks } from '@/lib/typokinetics/media-error';
import type { Line } from '@/lib/typokinetics/transcript';
import type { TypeScore } from '@/lib/typokinetics/types';
import { cn } from '@/lib/utils';
import { PartStrip } from './PartStrip';
import { NO_ENGINE, PLAIN_FRAME, setPlayerProbe, useTypokinetics, type Showing, type Stage } from './store';
import { librarySong, playerMediaFailed, useLibrarySong } from './use-library-song';

/*
 * The big player in the middle pane: the picked song (or a style's own sample lines) played live with
 * the score, the transport under it and the part strip under that. The player belongs to the compiled
 * preview: a new style, option or section reaches it as new props at the same frame; only a new pick,
 * picture, sound or a changed file on disk compiles it again, and then the playhead is put back.
 */

/** What the player remembers across a new compile (and the phone's Player tab coming back). */
const memory = {
  frame: 0,
  playing: false,
  /** the pick the player last played (`landed`) */
  landed: -1,
  /** the last style pick it answered (`cue`) */
  cue: 0,
  /** the song (`landed`) of the last style pick it answered */
  cueLanded: -1,
  /** the last jump it made (`seek`) */
  seek: null as object | null,
  loop: null as Looping | null,
  muted: false,
};

type Looping = Loop & { label: string };

/** The page writes the playhead into the store at most this often (ms), not every frame. */
const WRITE_EVERY = 125;
/** "Loading <style>…" shows only for a load that takes longer than this (ms). */
const PILL_DELAY = 150;

const nameOf = (id: string | null | undefined) => (id ? (cardOf(id)?.name ?? id) : '');
/** The style a score plays in the section in focus (the default's when it has none). */
const styleIn = (score: TypeScore, focus: string) => styleOf(score[focus] ?? score.default)?.id ?? null;

/** The link's ?at= has served once the person plays, moves the playhead or picks a style. */
const forgetLink = () => {
  if (useTypokinetics.getState().linkAt !== null) useTypokinetics.setState({ linkAt: null });
};

/** How each focus arrived, noted by the page itself (playhead.ts focusOrigin): the browser's :focus-visible turns on at the first key. */
const origin = focusOrigin<Element>();
// noted from the page's first load (this module loads with it), so a card clicked before the player shows counts too
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', e => origin.pointerDown(e.target), true);
  window.addEventListener('focusin', e => e.target instanceof Element && origin.focusIn(e.target), true);
  window.addEventListener('focusout', e => e.target instanceof Element && origin.focusOut(e.target), true);
}

/** What holds the focus now, as spaceActs reads it. */
const focusedNow = (): Focused => {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return null;
  return {
    tag: el.tagName,
    role: el.getAttribute('role'),
    type: el instanceof HTMLInputElement ? el.type : null,
    editable: el.isContentEditable,
    keyboard: origin.byKeyboard(el),
  };
};

/** The keys belong to a menu, a dialog, a select's list or a popup that took the focus while one is open; never to a tooltip. */
const overlayIsOpen = () => {
  const active = document.activeElement;
  const found = document.querySelectorAll('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], [data-radix-popper-content-wrapper]');
  return overlayOpen(
    [...found].map(el => ({
      role: el.getAttribute('role'),
      popper: !!el.closest('[data-radix-popper-content-wrapper]'),
      holdsFocus: !!active && el.contains(active),
    })),
  );
};

/* ---------- A style that throws ---------- */

/** Catches a style that throws while it draws; the next score (new edits) tries again. */
class StyleBoundary extends Component<{ edits: unknown; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    // a Library song's sound or picture that didn't load is not the style's fault: asked for once more instead
    if (playerMediaFailed(error.message)) return;
    useTypokinetics.getState().styleFailed(error.message);
  }
  componentDidUpdate(prev: { edits: unknown }) {
    if (prev.edits !== this.props.edits && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The preview's video inside the boundary: one component a compiled preview, so the player keeps it. */
const guarded = (Video: React.ComponentType<Record<string, unknown>>) =>
  function Guarded(props: Record<string, unknown>) {
    return (
      <StyleBoundary edits={props.edits}>
        <Video {...props} />
      </StyleBoundary>
    );
  };

/** The player's own error: for a Library song, never its words when it names a link, and a load failure asks for the links once more. */
function PlayerFailed({ message }: { message: string }) {
  const library = useTypokinetics(s => s.picked.kind === 'library');
  const [media] = useState(() => playerMediaFailed(message));
  const soundProblem = useLibrarySong(s => s.soundProblem);
  const text = media ? (soundProblem ?? 'Loading the song again…') : library ? withoutLinks(message) : message;
  return <div className="flex h-full items-center justify-center bg-background p-6 text-center text-sm text-destructive">{text}</div>;
}

/* ---------- The frame the picture sits in ---------- */

/** A box of the picture's shape, as wide as the pane allows and never taller than most of the screen. */
function Fitted({ width, height, className, children }: { width: number; height: number; className?: string; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth, h: Math.max(240, window.innerHeight * 0.62) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const scale = room.w ? Math.min(room.w / width, room.h / height) : 0;
  return (
    <div ref={outer} className="flex w-full justify-center">
      <div
        className={cn('relative overflow-hidden rounded-xl border', className)}
        style={scale ? { width: width * scale, height: height * scale } : { width: '100%', aspectRatio: `${width} / ${height}` }}
      >
        {children}
      </div>
    </div>
  );
}

/** The picture's backdrop while there is nothing to play yet: its still dimmed, else its plain colour. */
function Backdrop({ children }: { children: React.ReactNode }) {
  const frame = useTypokinetics(s => (s.picked.kind === 'sample' ? PLAIN_FRAME : s.frame));
  const mode = useTypokinetics(s => s.picture.mode);
  const thumb = useTypokinetics(s => (s.picked.kind === 'sample' ? null : s.picture.thumb));
  const light = mode === 'light';
  return (
    <Fitted width={frame.width} height={frame.height} className={light ? 'bg-stone-100 text-stone-700' : 'bg-neutral-950 text-neutral-200'}>
      {thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="absolute inset-0 size-full object-cover opacity-30" />
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm">{children}</div>
    </Fitted>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-2" role="status">
      <LoaderIcon className="size-4 animate-spin" aria-hidden /> {text}
    </span>
  );
}

/** What went wrong and the one way out. */
function Trouble({ message, action, onAction }: { message: string; action: string; onAction: () => void }) {
  return (
    <div className="flex max-w-md flex-col items-center gap-3" role="alert">
      <TriangleAlertIcon className="size-6 text-destructive" aria-hidden />
      <p className="whitespace-pre-wrap break-words text-sm">{message}</p>
      <Button variant="outline" size="sm" onClick={onAction} className="text-foreground">
        {action}
      </Button>
    </div>
  );
}

/** "Back to <the last style that played>", or with none, "Clear this style". */
const backLabel = (back: TypeScore, focus: string) => {
  const id = styleIn(back, focus);
  return id ? `Back to ${nameOf(id)}` : 'Clear this style';
};

/* ---------- The player ---------- */

/** Where a new player starts: the start (or the link's ?at=) for a new pick, else where the last one was; a jump asked meanwhile wins. */
const startOf = (stage: Stage, durationInFrames: number, fps: number, sample: boolean) => {
  const s = useTypokinetics.getState();
  const last = Math.max(0, durationInFrames - 1);
  const newPick = memory.landed !== stage.landed;
  let frame = newPick ? (!sample && s.linkAt !== null ? framesOf(s.linkAt, fps) : 0) : memory.frame;
  if (s.seek && s.seek !== memory.seek) frame = framesOf(s.seek.t, fps);
  return { frame: Math.min(last, Math.max(0, frame)), newPick, seek: s.seek };
};

function PlayerStage({ stage, showing }: { stage: Stage; showing: Showing }) {
  const { preview } = stage;
  const { fps, shelf } = preview;
  const sample = !!showing.sample;
  const manifest = showing.sample?.manifest ?? stage.manifest;
  const durationInFrames = showing.sample?.durationInFrames ?? stage.durationInFrames;
  const duration = durationInFrames / fps;
  const lines = useMemo(() => (manifest?.lyrics ?? []) as Line[], [manifest]);

  const Video = useMemo(() => guarded(preview.Video), [preview.Video]);
  // a region comes only from a project's type.json: kept as it was, never set here
  const region = useTypokinetics(s => s.region);
  // what the player is given: only the options each style's card lists, each within what it allows (a link's or another person's look is never trusted as is)
  const played = useMemo(() => playable(showing.score, shelfCards?.styles ?? []), [showing.score]);
  const inputProps = useMemo(() => ({ manifest, edits: scoreEdits(preview, played, region ?? undefined) }), [manifest, preview, played, region]);

  const spans: Span[] = useMemo(
    () => (manifest && !sample ? sectionSpans(manifest.sections ?? [], lines, shelf.baseLabel, duration) : []),
    [manifest, sample, lines, shelf, duration],
  );
  const bands: Band[] = useMemo(() => {
    if (!manifest) return [];
    try {
      const parts = shelf.splitByScore(lines, manifest.sections ?? [], played, shelf.TYPOKINETIC_IDS);
      return bandsOf(parts, shelf.partWindows(parts, lines, fps), duration);
    } catch {
      // a style the shelf lacks: the player says so; the strip shows no bands
      return [];
    }
  }, [manifest, lines, shelf, played, fps, duration]);

  const [start] = useState(() => startOf(stage, durationInFrames, fps, sample));
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(memory.muted);
  const [looping, setLoopingState] = useState<Looping | null>(() => (start.newPick ? null : memory.loop));
  const loopRef = useRef(looping);
  const setLooping = useCallback((next: Looping | null) => {
    loopRef.current = next;
    memory.loop = next;
    setLoopingState(next);
  }, []);
  const time = useTypokinetics(s => s.time);
  const focus = useTypokinetics(s => s.focus);
  const cue = useTypokinetics(s => s.cue);
  const seek = useTypokinetics(s => s.seek);
  const last = Math.max(0, durationInFrames - 1);

  // the new player takes over: what it starts from is remembered, and the clock shows it
  useEffect(() => {
    const resume = !start.newPick && memory.playing;
    memory.landed = stage.landed;
    memory.seek = start.seek;
    memory.frame = start.frame;
    if (start.newPick) memory.loop = null;
    useTypokinetics.setState({ time: secondsOf(start.frame, fps) });
    if (resume) player?.play();
  }, [player, stage.landed, start, fps]);

  // the player's events: the frame (into the store, a few times a second), play and pause, the loop
  useEffect(() => {
    if (!player) return;
    let wrote = 0;
    const write = (frame: number, now = false) => {
      const at = performance.now();
      if (!now && at - wrote < WRITE_EVERY) return;
      wrote = at;
      useTypokinetics.setState({ time: secondsOf(frame, fps) });
    };
    const onFrame = ({ detail }: { detail: { frame: number } }) => {
      memory.frame = detail.frame;
      const to = player.isPlaying() ? loopTarget(detail.frame, loopRef.current) : null;
      if (to !== null) player.seekTo(to);
      else write(detail.frame);
    };
    const onSeeked = ({ detail }: { detail: { frame: number } }) => {
      memory.frame = detail.frame;
      write(detail.frame, true);
    };
    const onPlay = () => {
      memory.playing = true;
      setPlaying(true);
      forgetLink();
      // a Library song's links last an hour: old ones are asked for again, once
      void librarySong.getState().beforePlay();
    };
    const onPause = () => {
      memory.playing = false;
      setPlaying(false);
      write(player.getCurrentFrame(), true);
    };
    player.addEventListener('frameupdate', onFrame);
    player.addEventListener('seeked', onSeeked);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);
    player.addEventListener('ended', onPause);
    return () => {
      player.removeEventListener('frameupdate', onFrame);
      player.removeEventListener('seeked', onSeeked);
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
      player.removeEventListener('ended', onPause);
    };
  }, [player, fps]);

  /** The person moved the playhead: the loop ends, the song plays on from there. */
  const moveTo = useCallback(
    (frame: number) => {
      if (!player) return;
      setLooping(null);
      forgetLink();
      player.seekTo(Math.min(last, Math.max(0, frame)));
    },
    [player, last, setLooping],
  );

  // a jump asked by the page (a section chip in the song's card)
  useEffect(() => {
    if (!player || !seek || seek === memory.seek) return;
    memory.seek = seek;
    moveTo(framesOf(seek.t, fps));
  }, [player, seek, fps, moveTo]);

  // a style picked: with a section in focus, play it from its start, looping it; with the whole song, play
  // on (the first pick starts the song); with sample lines, the new style's sample from its start, once it shows
  useEffect(() => {
    if (!player || cue === memory.cue) return;
    const s = useTypokinetics.getState();
    if (sample) {
      if (styleOf(showing.score.default)?.id !== styleOf(sampleScore(s.score, s.focus).default)?.id) return;
      memory.cue = cue;
      player.seekTo(0);
      player.play();
      return;
    }
    memory.cue = cue;
    // the first pick since this song landed starts it; later whole-song picks keep the playhead (lib/typokinetics/playhead.ts)
    const first = memory.cueLanded !== stage.landed;
    memory.cueLanded = stage.landed;
    const { from, loop } = cueStart({ focus: s.focus, first, linkAt: s.linkAt, lines, spans, now: secondsOf(player.getCurrentFrame(), fps) });
    if (s.linkAt !== null && from === s.linkAt) forgetLink();
    setLooping(loop ? { ...loopWindow(loop, fps, durationInFrames), label: loop.label } : null);
    if (from !== null) player.seekTo(Math.min(last, Math.max(0, framesOf(from, fps))));
    player.play();
  }, [player, cue, sample, showing, spans, lines, stage.landed, fps, durationInFrames, last, setLooping]);

  const toggle = useCallback(() => {
    if (!player) return;
    if (player.isPlaying()) player.pause();
    else player.play();
  }, [player]);

  const toggleMute = () => {
    if (!player) return;
    const next = !muted;
    if (next) player.mute();
    else player.unmute();
    memory.muted = next;
    setMuted(next);
  };

  // the page's keys: Space plays, the arrows step a frame (Shift a second), [ and ] the sections
  useEffect(() => {
    if (!player) return;
    // a Space the page took: its keyup must not click the card or button that holds the focus
    let tookSpace = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        if (!spaceActs(focusedNow(), overlayIsOpen())) return;
        e.preventDefault();
        tookSpace = true;
        if (!e.repeat) toggle();
        return;
      }
      if (isTextField(e.target) || overlayIsOpen()) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // tabs, sliders, lists and the panes' handles use the arrows themselves
        if (target?.closest('[role="slider"], [role="tablist"], [role="radiogroup"], [role="listbox"], [role="menu"], [role="separator"], [cmdk-root]')) return;
        e.preventDefault();
        player.pause();
        const by = (e.shiftKey ? fps : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
        moveTo(stepFrame(player.getCurrentFrame(), by, durationInFrames));
      } else if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const now = secondsOf(player.getCurrentFrame(), fps);
        moveTo(framesOf(e.key === '[' ? prevStart(spans, now) : nextStart(spans, now), fps));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !tookSpace) return;
      tookSpace = false;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [player, toggle, moveTo, fps, durationInFrames, spans]);

  // a page in the background plays no sound
  useEffect(() => {
    if (!player) return;
    const hide = () => document.visibilityState === 'hidden' && player.pause();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
    };
  }, [player]);

  // for a check in the browser: window.__typokinetics.player()
  useEffect(() => {
    if (!player) return;
    setPlayerProbe(() => {
      const frame = player.getCurrentFrame();
      return {
        frame,
        playing: player.isPlaying(),
        durationInFrames,
        style: sample ? (styleOf(showing.score.default)?.id ?? null) : styleAt(bands, secondsOf(frame, fps)),
      };
    });
    return () => setPlayerProbe(null);
  }, [player, durationInFrames, sample, showing, bands, fps]);

  const loadingStyle = useTypokinetics(s => s.loadingStyle);
  const [pill, setPill] = useState<string | null>(null);
  useEffect(() => {
    if (!loadingStyle) {
      setPill(null);
      return;
    }
    const timer = setTimeout(() => setPill(loadingStyle), PILL_DELAY);
    return () => clearTimeout(timer);
  }, [loadingStyle]);
  const recompiling = useTypokinetics(s => s.phase === 'loading');
  const compileError = useTypokinetics(s => (s.phase === 'error' ? s.error : null));
  const styleError = useTypokinetics(s => s.styleError);
  const song = useTypokinetics(s => s.song);
  const quiet = stage.sound ? null : sample ? 'Sample lines play without sound.' : (song?.audioNote ?? 'This song plays without sound.');
  const { backToPlayed, recompile } = useTypokinetics.getState();

  return (
    <div className="flex flex-col gap-3">
      <Fitted width={preview.width} height={preview.height} className="bg-neutral-950">
        <Player
          ref={setPlayer}
          component={Video}
          inputProps={inputProps}
          durationInFrames={durationInFrames}
          fps={fps}
          compositionWidth={preview.width}
          compositionHeight={preview.height}
          initialFrame={start.frame}
          initiallyMuted={muted}
          loop={sample || !!looping}
          style={{ width: '100%', height: '100%' }}
          acknowledgeRemotionLicense
          controls={false}
          clickToPlay={false}
          doubleClickToFullscreen={false}
          spaceKeyToPlayOrPause={false}
          errorFallback={({ error }) => <PlayerFailed message={error.message} />}
        />
        {(pill || (recompiling && !compileError)) && !styleError && (
          <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm" role="status">
            <LoaderIcon className="size-3 animate-spin" aria-hidden />
            {pill ? `Loading ${nameOf(pill)}…` : 'Getting the player ready…'}
          </span>
        )}
        {(styleError || compileError) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/90 p-6 text-center text-foreground">
            {styleError ? (
              <Trouble message={styleError.message} action={backLabel(styleError.back, focus)} onAction={backToPlayed} />
            ) : (
              <Trouble message={compileError ?? ''} action="Try again" onAction={recompile} />
            )}
          </div>
        )}
      </Fitted>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Hint label={playing ? 'Pause' : 'Play'} keys="Space">
          <Button size="icon" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} disabled={!player}>
            {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
          </Button>
        </Hint>
        <span className="text-xs tabular-nums text-muted-foreground">
          {clockOf(time)} / {clockOf(duration)}
        </span>
        {looping && (
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <span className="truncate">Looping {looping.label}</span>
            <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setLooping(null)}>
              Play on
            </Button>
          </span>
        )}
        {stage.sound && (
          <Hint label={muted ? 'Sound on' : 'Mute'}>
            <Button variant="ghost" size="icon" className="ml-auto" onClick={toggleMute} aria-label={muted ? 'Sound on' : 'Mute'} aria-pressed={muted}>
              {muted ? <VolumeXIcon className="size-4" /> : <Volume2Icon className="size-4" />}
            </Button>
          </Hint>
        )}
      </div>
      {quiet && (
        <p className="-mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
          <VolumeXIcon className="mt-px size-3.5 shrink-0" aria-hidden /> {quiet}
        </p>
      )}

      <PartStrip
        duration={duration}
        time={time}
        spans={spans}
        bands={bands}
        focus={focus}
        plain={sample}
        onScrub={t => moveTo(framesOf(t, fps))}
      />
    </div>
  );
}

/* ---------- The pane's player, in each of its states ---------- */

/** On `next dev` the styles' code is watched as the Remotion editor watches a project: on focus and every 2 s. */
function useDiskWatch() {
  const watching = useTypokinetics(s => s.engineFrom === 'repo' && !!s.stage);
  useEffect(() => {
    if (!watching) return;
    const check = () => {
      if (document.visibilityState === 'visible') void useTypokinetics.getState().checkDisk();
    };
    const poll = setInterval(check, 2000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', check);
    };
  }, [watching]);
}

export function PlayerPanel() {
  const noEngine = useTypokinetics(s => s.phase === 'error' && !s.engine);
  const picked = useTypokinetics(s => !!styleOf(s.score.default));
  const stage = useTypokinetics(s => s.stage);
  const showing = useTypokinetics(s => s.showing);
  const compileError = useTypokinetics(s => (s.phase === 'error' ? s.error : null));
  const styleError = useTypokinetics(s => s.styleError);
  const loadingStyle = useTypokinetics(s => s.loadingStyle);
  const focus = useTypokinetics(s => s.focus);
  const { backToPlayed, recompile } = useTypokinetics.getState();

  // the player follows what is picked; leaving the pane (the phone's Player tab) leaves it paused
  useEffect(() => {
    void useTypokinetics.getState().refreshPlayer();
    const unsubscribe = useTypokinetics.subscribe((s, prev) => {
      if (
        s.engine !== prev.engine ||
        s.landed !== prev.landed ||
        s.picture !== prev.picture ||
        s.song !== prev.song ||
        s.frame !== prev.frame ||
        s.pickSource !== prev.pickSource ||
        s.score !== prev.score ||
        s.focus !== prev.focus
      )
        void s.refreshPlayer();
    });
    return () => {
      unsubscribe();
      memory.playing = false;
    };
  }, []);
  useDiskWatch();

  if (noEngine || !picked) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl border bg-muted p-6 text-center text-sm text-muted-foreground">
        {noEngine ? NO_ENGINE : 'Pick a style to play it.'}
      </div>
    );
  }
  // a new compile is a new player, put back where the last one was
  if (stage && showing) return <PlayerStage key={stage.key} stage={stage} showing={showing} />;
  return (
    <Backdrop>
      {compileError ? (
        <Trouble message={compileError} action="Try again" onAction={recompile} />
      ) : styleError ? (
        <Trouble message={styleError.message} action={backLabel(styleError.back, focus)} onAction={backToPlayed} />
      ) : stage && loadingStyle ? (
        <Waiting text={`Loading ${nameOf(loadingStyle)}…`} />
      ) : (
        <Waiting text="Getting the player ready…" />
      )}
    </Backdrop>
  );
}
