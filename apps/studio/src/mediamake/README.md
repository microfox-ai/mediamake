# src/mediamake

mediamake's editor presets and waveform atoms as studio scenes. A lyric video made here uses
the same caption and waveform code as the mediamake editor, so a look set up in a mediamake
timeline can be reused as is.

| Scene / helper | What it does |
| --- | --- |
| `CaptionLayer` | Lyrics through any synced caption preset (`sub-vertical-float`, `sub-fast-rap-static`, `sub-kinetic-motion`, `sub-kinetic-gradient-flow`, `sub-scrolling-vertical`) with its own inputs. Lines from a mediamake `lyrics.json` keep their `metadata.htmlText` (`<b>` highlights, `<br/>` breaks). |
| `VerticalFloatLyrics` | The same for `sub-vertical-float` only; `style` takes the preset's inputs. |
| `WaveformLayer` | `spectrum-fill` (with the Wave Look action's looks: `single-wave` … `fearless-beats`, plus `impact`), `spectrum-line`, or `waveform-audio` (the waveform preset: `waves` = WaveformHistogram, `static` = WaveformHistogramRanged). `mirrorX` flips it onto the other edge. |
| `CoverBackdrop` | The picture behind everything (default: the first image in `input/`): zoom or pan loop (from `origin`), beat kick, dim, bottom fade for a wave strip, energy shake, and a `look`. `defocus` stretches (the lens losing and finding focus). `coverMotion` / `coverPoint` say where a point of the picture is on screen at any time. |
| `PictureLook` | The cover's `look`: the poster treatments made alive — grade, posterize, duotone, curves, chromatic split (on kicks), bloom (pulsing on the beat), animated grain, vignette, light leak, god rays from a picture point, embers, halftone, paper, dust, flicker, scanlines, letterbox, `heat` haze. |
| `Subject` | The subject cut out of the picture (BiRefNet), drawn over the visualizers with the clean plate as the cover: her own grade and exposure, `depth`, `rim` light, `echo` copies on hits, a `sweep` sheen, a neon `outline`, a `wash` and `grain` so her own colours sit in the world, a share of the camera's motion `blur`, a power-up `tremor` that can rise through the song. |
| `StackedLyrics` | The lyrics as typography: per line small tracked caps that wrap in a column and the hero word (its `<b>`) big in a second face, in side columns that alternate, at the centre bottom (`center`, non-chorus lines), or alone line by line from a section on (`power`); words wait dim and fill in as sung. Fonts are files in the project. |
| `LogoSting` | A channel's logo animation (transparent webm) over the intro in a box, fading out at the layer's end. |
| `GlyphLyrics` | Kinetic lyrics drawn from font outlines (no web font, the same in the editor): per line a small stack built word by word as sung, small words dropping in under a smear, the hero slamming in from the side with a ghost, a flare and a pen trace; the stack creeps while held and smears out as the next line comes in. Optional glitch, swash, a chorus face, and a title card traced then filled with liquid. Fonts come from `mm glyphs <slug>` + `registerGlyphs`. |
| `SpinOverlay` | An overlay clip (a ring of fire, a halo) turning about a frame point and swelling on the beat; the rest is OverlayVideo's. |
| `ChannelTitle` | The channel's name under the end logo, letter-spaced and spreading apart as it fades in, from font outlines. |
| `glyphs.ts` | `registerGlyphs()` / `glyphFont()` / `setGlyphs()`: a project's fonts as outline data (video/glyphs.ts, written by `mm glyphs <slug>`). |
| `Visualizers` | WaveformLayer kinds beyond bars and lines: `halo`, `horns` (a ring whose bass rises as two ears), `yantra`, `sparks`, `gather` (energy streaming into a point and an `orb` that grows over the song), `rings`, `bolt`, `flames`, from the same FFT and the song's onsets; `at` points follow the cover's motion (and its `jolt`); `when` windows. |
| `TrackTitle` | Title plus a boxed artist line, the layout of the waveform scene preset. |
| `OverlayText` | A text-overlay line with blur in/out: channel tags, titles, credits. |
| `OverlayVideo` | A looping overlay clip in `screen` blend (particles, dust, light leaks); or luma-keyed (`luma`) onto a light picture, in a `box` (`feather`, `rotate`, `flip`), played on the hits (`hits`, `cut`), in `when` windows, moving with the picture (`follow`), over the subject (`front`). |
| `look.ts` | A waveform lyric video as data: `Look` = picture + **wave** + **font set** + **caption setup** (+ title, texts, overlays). `Storyboard` = a project's candidates for each step and its picks; catalog ids or designs written out; `tintWave()` recolours a wave. Pure: Node scripts import it. |
| `lookVideo()` / `storyboardVideo()` | A Look, or a storyboard's picks, as a project (`defineProject`). |
| `WaveLab` | The `wave-lab` composition: any Look on any project's song, with an ID badge. `mm wave-lab` shoots it. |
| `lyricVideo()` / `waveformVideo()` | The older whole-project templates, with `LYRIC_STYLES` / `WAVE_STYLES`. |
| `runPreset()` / `PresetTree` | Run any synced preset and render its component tree. |

The waves, font sets and caption setups to start from are in **`apps/studio/catalog/`**;
`mm wave-lab catalog` shoots each into `out/waveform-catalog/`.

```tsx
// projects/<slug>/video/storyboard.ts — the three steps, then the picks
import { tintWave, type Storyboard } from '@mediamake/engine/lyrics/look.ts';

export default {
  base: { cover: { image: 'cover.jpg', beatKick: 0.5 } },
  waves: { W1: 'side-bars-white', W2: tintWave('fill-fearless-white', '#e11d48', '#fecdd3') },
  fonts: { F1: 'calligraffitti-bebas', F2: 'cormorant-montserrat' },
  captions: { C1: 'sentence-float-2', C2: 'blur-float-4' },
  pick: { wave: 'W2', fonts: 'F1', captions: 'C2' },
} satisfies Storyboard;

// projects/<slug>/video/index.tsx
import { storyboardVideo } from '@mediamake/engine/lyrics';
import storyboard from './storyboard';
export default storyboardVideo('<slug>', storyboard);
```

```bash
mm wave-lab <slug> looks      # L1, L2 … the picture's style (storyboard `looks`)
mm wave-lab <slug> waves      # W1, W2 … → out/<slug>/<slug>-storyboard/waves/
mm wave-lab <slug> waves --clip=6   # + a 6 s clip of each, and a reel
mm wave-lab <slug> final      # the picked look, four moments
```

A storyboard may also have a `type` step (T1, T2, …): a type score naming a typokinetic style per section of the
song (`src/typokinetics`). A picked `type` replaces the preset captions. Two settings for it sit on the storyboard's
`base`: `typeRegion` says where the type goes, and `picture` says whether the picture is `'dark'` (the default) or
`'light'`. With a type step the video always has one picture layer directly under the lyrics: it inverts the picture
when a style wants the other kind under its words (rumble), grades it and lays a flash over it when a style asks, and
draws nothing while none asks. A re-crop (`cut`) a style asks for goes into the cover's motion, which the cover, the
subject, the overlays and the visualizers that follow it share. With a `subject`, a second lyrics layer directly under
her draws the styles that ask to be behind her, and both lyrics layers get her, so a style that draws the artwork shows
her cut-out over the plate (the shelf's README, "What a style may ask of the picture"):

```ts
base: { typeRegion: { x: 960, y: 80, width: 880, height: 920 }, picture: 'dark' },
type: { T1: { default: 'kinetic', chorus: 'comet-streak' } },
pick: { wave: 'W2', type: 'T1' },
```

Layers come in order: picture, overlays, waves (with a subject: the overlays and visualizers behind her, the lyrics
behind her when there is a type step, the subject, then the front overlays and strips), title, captions, the type
picture layer, lyrics, texts. Lyrics and waves run at `'all'`, so caption times stay the song's own.

## Projects made from a mediamake timeline

Put the timeline's song and picture URLs in `input/sources.json`
(`{ "song.mp3": "<url>", "cover.jpg": "<url>" }`) and its captions in `input/lyrics.json`
(`{ "captions": [...] }`, metadata kept), then:

```bash
mm fetch-inputs <slug>
mm prepare <slug>
```

## Keeping presets in sync

`presets.json` is generated from `apps/mediamake/components/editor/presets/registry`, and
`html-text.ts` from `apps/mediamake/lib/captions/html-text.ts` (the htmlText helpers the editor
injects on `props.helpers`; `runPreset` injects them too, so `<b>` and `<br/>` work as in the
editor). After a preset or those helpers change there, run:

```bash
mm sync-presets
```

The presets and `@microfox/remotion` atoms style themselves with Tailwind classes, so the app
enables Tailwind (`remotion.config.ts`, `scripts/stills.ts`, `src/index.css`).
