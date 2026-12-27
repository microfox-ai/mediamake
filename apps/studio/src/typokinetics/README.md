# Typokinetics

A typokinetic is a style of lyric motion: a whole lyric scene with its own rules. It is given timed lines
and a region of the picture, and it draws the words inside that region.

This folder is the shelf of them. Each style has a folder and a card. A video picks a style for each part
of the song, and the shelf plays them. Nothing here is tied to one song.

`mm typo` lists every style on the shelf, one line each, and `mm typo show <id>` prints a card in words. The three
made first:

| id | what it does |
| --- | --- |
| `kinetic` | A few words a screen. Small spaced capitals rise in as each word is sung. The marked word stands big in gold metal. |
| `comet-streak` | A small line builds word by word. Each hero word streaks in like a comet and settles with a flare. |
| `rumble` | Whole words flashed a screen at a time, each in its own hand-drawn lettering that boils from frame to frame. |

## What a style can lead with

A style is not a fixed set of slots. Its star can be any of these, and its card says which:

- what appears at once (letter, word, phrase, sentence, stanza), and whether screens replace each other
- the handover between screens
- the lettering (a new hand-drawn look per word, boiling letters)
- the material (neon, glow, grunge)
- graphics beside the words (rings, boxes, doodles)
- the whole frame (inverting the picture, flash frames)
- how hero words differ from the rest
- variety itself
- a different style for each section of the song

The card describes this with search words from `traits.json`. The words are grouped: `unit`, `build`, `lead`,
`layout`, `enter`, `sustain`, `exit`, `handover`, `letterforms`, `material`, `graphics`, `frame`, `emphasis`,
`picture` and `drivenBy`. `unit`, `build`, `lead` and `drivenBy` take one word. Every other group takes a list.

## The folder of one style

```
src/typokinetics/<id>/
  index.tsx     the style: a default export { Scene, defaults, hits?, picture?, parts? }
  plan.ts       what is where and when, worked out from the lines (pure): plan and boxesAt
  options.ts    the options' type, DEFAULTS and optionsOf (pure)
  card.json     the card
  sample.json   a few timed lines, for a preview with no song picked ({ "lines": [...] })
  LICENSES.md   every font the style uses
  glyphs.json   (only a style that draws its own letter outlines) the outlines, made by `mm typo glyphs`
scripts/typokinetics/<id>.test.ts   its tests: conform('<id>', …) and its own
```

A style may add any other files in its own folder (rumble has `build.ts` and `styles.ts`). A folder whose name starts
with `_` is not a style: `mm typo` leaves it out. `_template` is the one there is: a working style (a plain line that
fades) that `mm typo new` copies. The three styles made before it (`kinetic`, `comet-streak`, `rumble`) are laid out
their own way.

## The list and the loaders

Two files of the shelf are written by `mm typo index` from the style folders (each folder with a `card.json`), sorted by
id, and never edited by hand:

- `list.ts`: `TYPOKINETIC_IDS` and the type `TypokineticId`.
- `registry.ts`: `LOADERS`, one `() => import('./<id>/index.tsx')` a style.

No style is loaded until a score names it. `index.ts` has:

```ts
loadStyles(ids: string[]): Promise<Record<string, Typokinetic<any>>>   // an id the shelf lacks rejects, naming the shelf's ids
useStyles(ids: string[]): Record<string, Typokinetic<any>> | null      // in a scene: null until loaded; the render waits
styleIds(score: TypeScore, lines?: LyricLine[]): string[]              // every style a score can reach
```

`styleIds` gives the styles the score names, a style named by a `heroEffect` option, and, when lines are given, a style
a line's `metadata.type` names. Each style loads once per page; the hosted editor fetches every style's files with the
project and runs only the ones asked for.

The default export has the type `Typokinetic<O>` from `types.ts`:

```ts
export type Typokinetic<O = Record<string, unknown>> = {
  Scene: React.ComponentType<TypokineticProps<O>>;
  defaults: O;
  hits?: (lines: LyricLine[], options: O, manifest: Manifest) => Hit[];
  picture?: (lines: LyricLine[], options: Partial<O>, manifest: Manifest) => (t: number) => PictureWant;
  parts?: { heroEffect?: React.ComponentType<HeroEffectProps>; layout?: LayoutPart };
  behind?: boolean | ((options: O) => boolean);
};
export type PictureWant = PictureTone | PictureState;   // PictureTone is 'light' | 'dark' | null
```

`hits` and `picture` are explained under "Hits and states", `picture` and `behind` again under "What a style may ask of
the picture", `parts` under "Parts".

## What a scene gets

```ts
export type TypokineticProps<O = Record<string, unknown>> = SceneProps<{
  lines: LyricLine[];
  region: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  options: O;
  artwork?: { src: string; over?: string };
}>;
```

- `lines` are only the lines this style draws. Times are in song seconds.
- `region` is `{ x, y, width, height }` in picture pixels. It is the only place the style may draw.
- `fonts` is the video's font set. A style with its own lettering can ignore it.
- `colours` is `{ word, hero, accent? }`, taken from the artwork. A style may ignore it.
- `options` are the style's defaults with the score's options on top.
- `artwork` is the picture as the video draws it, when there is a still one: `src` the cover's still, and `over` the
  cut-out subject's when the video has one (then `src` is the clean plate). Draw it with `artworkFill` or
  `artworkImage`, never with `artwork.src` alone. A style must still draw without it. See "What a style may ask of
  the picture".
- `manifest` and `section` come with every scene, as in the kit. Time comes from `useSongTime()`.

A hero word is a `<b>` mark in a line's `metadata.htmlText`.

## The card

`card.json` is checked by `card.ts` (`parseCard`). Only `id`, `name` and `about` are required.

| field | what it holds |
| --- | --- |
| `id` | lower case letters, digits and dashes. It must be the folder's name. |
| `name`, `about` | what people read |
| `from` | the video it came from |
| `skill` | the skill that makes videos with it |
| `traits` | search words, only from `traits.json` |
| `tags` | free words |
| `suits` | section labels it fits (`verse`, `chorus`, `chant`, ...) |
| `needs` | what it needs in the song or the video, in words |
| `scripts` | the writing systems it covers. Default `["latin"]`. |
| `options` | one entry per option (below) |
| `parts` | `heroEffect` and/or `layout`, the parts it offers |
| `sample` | `{ video, poster? }`, https links |
| `references` | `{ pins?, made? }` |

An option entry is `{ name, type, default, min?, max?, choices?, about? }`. The type is one of `number`,
`colour`, `font`, `choice`, `boolean`, `text`.

**An option's name is the real path into the style's options.** A nested option is written with a dot:
comet-streak's `comet.speed` is `options.comet.speed`.

## The rules

1. **A style imports only** `react`, `remotion`, the `@remotion/*` packages the in-browser editor allows
   (`apps/mediamake/lib/remotion-editor/host-modules.ts`), the kit (`../../kit/...`, or `@mediamake/engine` in
   a `.tsx` file), files in its own folder, and the shelf's own top-level files: `../types`, `../sections`,
   `../region`, `../random`, `../options`, `../artwork`. `import type` is allowed from anywhere in the engine. Only
   `kinetic` also imports `../../mediamake/KineticLyrics`. Never another style's folder (`../<another-style>/...`) and
   never the shelf's player (`../TypeScore`).
   A style drawn as a 3D scene (`camera-fly` is the one there is) may also import `three` and `@react-three/fiber`,
   which the editor hosts beside `@remotion/three`; never `@react-three/drei` (its text fetches fonts of its own) or
   a path into `three` (`three/examples/...`). Its scene is a `<ThreeCanvas>` (`@remotion/three`) and a pure function
   of the song time: no `useFrame` clock, and the three.js code stays in `.tsx` files that only draw what the plan
   (`plan.ts`, with no three import, so node can test it) works out.
   `mm typo check` reads each `import ... from` and `export ... from` line of a style's files and fails one that names
   anything other than `react`, `remotion`, a package starting `@remotion/` (any of them, not only the ones the editor
   allows), `three`, `@react-three/fiber`, `@mediamake/engine`, a path that starts `./` and never climbs out of the folder (no `..` in it), the kit
   (`../../kit`) or one of those six shelf files by name (`importAllowed` in `scripts/typo-lib.ts`). It does not read
   `import()` or `require`. Keep to the rule yourself there.
2. **A style draws only inside its region.** `region.tsx` has `RegionClip`, which clips what the style draws to the
   region and fades it (the type, not the picture) across a margin at each edge, so type is not cut off in a straight
   line. Every style draws inside it.
3. **A style draws no background behind the words.** No paper box, no ink box. Letters sit on the picture.
   Changing the picture (inverting it, shaking it) is the video's job. See hits and states below.
4. **A style works on any song.** It may not need beats, onsets or hero marks, and its lines may have no
   section. Every per-song choice (which lettering a screen gets, which side a line enters from) is worked out
   from the lines in a repeatable way. `random.ts` has `hash` and `rng` for this: the same text gives the
   same numbers on every render.
5. **Only open-licence fonts.** A style with fonts or outlines lists each one in its `LICENSES.md`: font,
   licence, link. Font outlines (`glyphs.json`) are built with `mm typo glyphs` and committed. The font files
   themselves are not.
6. **Options merge one level deep.** A style merges a score's options over its defaults, and over a nested
   object one level down, in one place, with a test. `options.ts` of the shelf has the merge (`mergeOptions`); a style's
   `optionsOf` calls it, and `conform` tests it. (`cometOptions`, `rumbleOptions` and `kineticOptions` are the older
   styles' own.)
7. **Pure helpers are plain `.ts`.** A file a node test imports has no JSX, touches no DOM at import time, writes
   `.ts` in its imports and uses `import type` for types.
8. **The part bound: a style is off the screen before another part's line.** In a score of several styles a style
   gets only its own lines, and the song's other lines are in `manifest.lyrics`. Nothing of a line is drawn later than
   0.2 s and one frame before the next line that belongs to another part (`PART_LEAD` in `sections.ts`). The shelf
   enforces it: `TypeScore` draws a part only inside its windows (`partWindows`, below), so what a style would still
   show there is cut, not faded. A style that wants its own exit seen ends it before the bound itself, as
   `_template/plan.ts` does (`boundOf`).
9. **The lateness cap: a word is first drawn within 0.2 s of its start.** However fast the singing and however long
   the run, a word is on the screen by its start + 0.2 s (and a frame), and the delay never adds up from line to line.
   When lines come faster than a style's shortest reading time, the reading before gives way (it is cut short); the
   new one is never queued behind it. `conform` checks it on a verse, a fast verse, a chant and two runs of 20 lines
   0.2 s and 0.3 s apart.

## How a video uses styles

### `TypeScore`

`TypeScore.tsx` is the scene a video draws. Its props:

```ts
export type TypeScoreProps = {
  score: Score;
  region?: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  cover?: CoverBackdropProps;   // the video's cover settings: the styles get its picture as `artwork`
  subject?: SubjectProps;       // the video's cut-out subject: her still goes over the cover's (`artwork.over`)
  layer?: 'front' | 'behind';   // only the parts behind the subject, or only the others; default every part
};
```

A score names a style for each section label, with a default:

```ts
export type StyleRef = string | [id: string, options: Record<string, unknown>];
export type TypeScore = { default: StyleRef } & { [section: string]: StyleRef | undefined };
```

```ts
const score: TypeScore = {
  default: 'kinetic',
  chorus: ['comet-streak', { size: 130 }],
  chant: 'rumble',
};
```

With no `region`, the frame is used with 8% left empty on every side.

A line's section is, in this order:

1. its `metadata.section`
2. else the `manifest.sections` entry its start falls in
3. else none, and it goes to `default`

Labels are free words. A trailing number is dropped (`chorus-2` counts as `chorus`).

A line whose `metadata.type` names a style on the shelf goes to that style, whatever its section.

`splitByScore` (in `sections.ts`) does the splitting. `TypeScore` loads the styles its score reaches (`useStyles`),
draws nothing until they are there (the render waits), then gives each style only its own lines and draws them
all.

**Part windows.** Two parts of a score never draw at once. `partWindows` (in `sections.ts`) cuts the song into
stretches, one a run of lines in a row that belong to one part: a part's window closes 0.2 s and one frame before the
next line of another part, and that part's window opens there, so the windows tile the song with no overlap and no
gap. `TypeScore` hides a part outside its windows (it stays mounted), and `scorePicture` answers for the part whose
window it is. A score with one part has one window, the whole song, and draws as it always did. A style whose exit
would run past its window is cut there (rule 8).

### In a storyboard

The storyboard (`src/mediamake/look.ts`) has a `type` step, with candidates named T1, T2 and so on:

```ts
// projects/<slug>/video/storyboard.ts
export default {
  base: {
    cover: { image: 'cover.jpg' },
    typeRegion: { x: 960, y: 80, width: 880, height: 920 },
    picture: 'dark',
  },
  waves: { W1: 'side-bars-white' },
  type: {
    T1: { default: 'kinetic', chorus: 'comet-streak' },
    T2: { default: 'rumble' },
  },
  pick: { wave: 'W1', type: 'T2' },
} satisfies Storyboard;
```

A picked type score replaces the preset captions. A candidate of `null` draws no type.

Two things about the type sit on the storyboard's `base`:

- `typeRegion` (a `Region`) sets where the type goes. With none, the frame is used with 8% left empty on every side.
- `picture` says what the picture is as it comes: `'dark'` (the default) or `'light'`. When a picked style wants the
  other kind of picture under its words (rumble does, see below), the video adds one layer directly under the lyrics
  that inverts everything beneath it whenever the style asks. A storyboard with a type step always has this layer; it
  draws nothing when none of the styles the score reaches says what picture it wants. A storyboard with no type step has
  no such layer and loads no style.

So T2 above, rumble on a dark cover, needs nothing more: in rumble's paper state the picture is inverted to light,
under its dark letters, and in its ink state it is shown as it is, under its light letters.

### In a hand-built project

A project with no `storyboard.ts` adds the scene as one more layer:

```tsx
layer({ scene: TypeScore, at: 'all', props: { score, region } })
```

Give it the cover's props (`cover`) for the styles' artwork, and when the picture has a cut-out subject, the Subject
layer's props too (`subject`), so the artwork has her over the plate.

### The preview project

`preview.tsx` is a small project that shows any score over one picture. The Typokinetics page compiles it in the
browser and plays it, so the page runs the same scene code as a video. A video never imports it.

```ts
previewProject(input: PreviewInput): ProjectDefinition
// input: id, width, height, fps, cover?, subject?, picture ('dark' | 'light'), region?, score, audio?: false
```

With no `cover` the backdrop is a plain colour (`#0b0b0d` for a dark picture, `#f4f1ea` for a light one). `audio: false`
plays it silent (sample lines have no song). Its layers, bottom to top, each over the whole song and named by
`PREVIEW_LAYERS`, are the order of a video made from a look:

| name | layer |
| --- | --- |
| `backdrop` | `CoverBackdrop` with the cover, or the plain colour |
| `type-behind` | `TypeScore` with `layer: 'behind'`, only with a subject |
| `subject` | `Subject`, only with a subject |
| `type-picture` | `TypePicture` with the score and the picture |
| `type` | `TypeScore` with the score, the region, the cover and the subject (`layer: 'front'` with a subject) |

With a cover, every layer that gets it gets it with the score as `typeScore`, as a video made from a look does, so a
style's `cut` re-crops the cover and the subject together. The page changes a layer's props by its name (the score, the
region; with a cover, also `typeScore` on the backdrop and `cover.typeScore` on the others). `shelf` holds what the page needs of the shelf
besides the scenes: `styleIds`, `splitByScore`, `partWindows`, `baseLabel`, `sectionOf` and `TYPOKINETIC_IDS`.

## Hits and states

A style draws only inside its region. A video often does more when a word lands: it shakes the subject, moves
the camera, flips the picture. The style tells the video when, and the video does it.

- **`hits(lines, options, manifest)`** gives the moments the style lands: `{ t, strength, lineId }`, `t` in song
  seconds, `strength` from 0 to 1. `scoreHits(lines, score, manifest, styles)` (from `index.ts`) merges every part's hits in
  time order. `styles` are the loaded styles (`loadStyles(styleIds(score, lines))`, or `useStyles` in a scene).
- **`picture(lines, options, manifest)`** says what picture the style wants under its words: it returns
  `(t) => 'light' | 'dark' | null`, null for the picture as it is. `scorePicture(lines, score, manifest, styles)` (from `index.ts`)
  answers for a whole score: each part's style over its own stretches of the song (a run of its lines in a row), and
  null outside them or for a style with no `picture`. A storyboard uses it by itself (see "In a storyboard"). A
  hand-built video adds the `TypePicture` scene (`TypePicture.tsx`) under the lyrics, with the score and the picture's
  kind, or reads `scorePicture` itself. `scoreWantsPicture(score, lines, styles)` says whether any style the score
  reaches over those lines has a `picture`.
- **A state function.** A style whose states change the picture publishes them. Rumble does:

  ```ts
  rumbleState(lines: LyricLine[], options: RumbleOptions | Record<string, unknown>, manifest: Manifest)
  ```

  It returns `(t) => state`: `0` paper, `1` ink, `2` a third state used by a strobe. The video changes its
  picture to match. **A paper state is a light picture, and an ink state is a dark one.** On a picture that is
  already dark, the video inverts it in the paper state. Rumble's `ink`, `paper`, `invertedInk` and `invertedPaper`
  colours follow the state. Its `picture` is this state: paper (0) wants a light picture, ink (1 and 2) a dark one.

## What a style may ask of the picture

A style draws only its type. What happens to the picture, the video does, from what the style says. A style can say
three things.

**A picture state.** `picture` may answer, at each moment, a tone (`'light'`, `'dark'`, null) or a whole state:

```ts
export type PictureState = {
  tone?: 'light' | 'dark' | null;   // as a tone alone
  grade?: { brightness?: number; contrast?: number; saturate?: number; hue?: number; blur?: number };  // 1 = as it is; hue in degrees, blur in px
  flash?: number;                   // light over the picture, 0 (none) to 1 (white)
  cut?: { scale: number; x: number; y: number };  // a re-crop: scale >= 1 about the frame point (x, y), each 0 to 1
};

// a cut on every word, as if the picture were a new shot: a small flash and a new framing
picture: (lines, options) => t => (onWord(lines, t) ? { flash: 0.4, cut: { scale: 1.3, x: 0.6, y: 0.4 } } : null)
```

The video's one picture layer (`TypePicture`) turns the tone as before, joins the grade into the same filter
(`pictureFilter`: the tone, then hue, brightness, contrast, saturate, blur) and lays the flash over it as white. The cut
goes into the cover's motion, so the cover, the subject, the overlays and the visualizers that follow it re-crop
together (in a video made from a look; a hand-built video gives its cover props `typeScore`). `pictureState(want)`
turns a tone into a state; `isPictureWant(x)` says whether an answer is one the video can apply.

**The cap.** A style changes the picture's tone, starts a flash or cuts **at most 3 times a second**, and a flash is gone
**within 0.2 s**. The conformance tests check it when a style gives its `picture` to `conform`. The cap binds every style built from
now on. Rumble, rebuilt from an approved video, is exempt: on fast stretches its tone flips up to about 5 times a second.

**The artwork.** A style that draws pieces of the picture itself (inside its letters, in panels) gets `artwork`:
`{ src, over? }`. `src` is the cover's still. When the video cuts its picture into a clean plate and a cut-out subject
(the cover draws the plate, the `Subject` layer her over it), `src` is the plate, the empty picture, and `over` is her
cut-out's still, lying frame-aligned over it. So a style never draws `artwork.src` alone: it draws the artwork with
`artworkFill`, `artworkImage` or `artworkLayers` (`artwork.ts`), which lay `over` on `src`. Every layer is drawn in the
same box with the same fit, the cover's (CSS `background-size: cover` = SVG `preserveAspectRatio="xMidYMid slice"`),
also when a style fits a part of the picture into a shape: the subject then stays on her place in the plate.

`artworkFill` is a frame-sized layer of the picture, positioned from the frame's origin, for a shape whose top-left
corner is at `at`:

```tsx
<div style={{ position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden' }}>
  {artwork && <div style={artworkFill(artwork, { width, height }, { x, y })} />}
</div>
```

`artworkImage(artwork)` is the CSS `background-image` value alone (`url("over"), url("src")`, or `url("src")`), for a
style that lays out the layer itself, e.g. letters filled with the picture:

```tsx
<div style={{ backgroundImage: artworkImage(artwork), backgroundSize: 'cover', backgroundPosition: 'center', backgroundClip: 'text', color: 'transparent' }} />
```

`artworkLayers(artwork)` is the list of pictures, bottom to top (`[src]` or `[src, over]`; `[]` with no artwork), for
a style that draws them itself, e.g. as SVG `<image>`s, each in the same box:

```tsx
{artworkLayers(artwork).map(src => <image key={src} href={src} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" />)}
```

A video made from a look with a `subject` gives her to the lyrics (`TypeScore`'s `subject`); a hand-built video passes
`subject={…}` (the Subject layer's props) beside `cover={…}`. There is no `over` when her cut-out cannot lie
frame-aligned over the cover's still: a cover drawn `fit: 'contain'`, or a cut-out that is a clip. Both are still copies:
they do not follow the cover's motion or hers (her depth, tremor, dance, later stages). With no artwork the style draws
its type alone.

**Behind the subject.** `behind: true` (or a function of the options) asks for the style to be drawn behind the
picture's cut-out subject:

```ts
export default { Scene, defaults: DEFAULTS, behind: o => o.depth === 'behind' } satisfies Typokinetic<Options>;
```

A video made from a look with both a type step and a `subject` draws a second `TypeScore` (`layer: 'behind'`) directly
under the subject, and the top one with `layer: 'front'`. The picture layer sits above both, so a behind style's letters are
inverted, graded and flashed with the picture (they are part of it), while the front letters are not. With no subject there is one lyrics layer, and a behind style
draws in front, as every style does; its card says so. `scoreWantsBehind(score, lines, styles)` says whether any style
the score reaches asks.

## Direction

Direction is hand-written notes for one song. It is optional: with none, a style still works on any song. It is
how a style keeps the craft of the video it came from without being tied to that song.

Rumble takes it as the option `direction`. It can be given as an object or as JSON text (the card's `text`
option). Empty text is none. Not valid JSON is an error.

```ts
export type RumbleDirection = {
  title?: { text: string; from: number; to: number };
  black?: { from: number; to: number }[];
  strobe?: { from: number; to: number; loop: number[] };
  devices?: { at: number; to: number; doodle: Doodle }[];
  impacts?: number[];
  chains?: string[];
  screens?: Record<string, Partial<Screen>>;
  icons?: { from: number; to: number };
};
```

- `title`: a title lockup before the first line.
- `black`: stretches held inverted (song seconds). Given, they replace the inversion worked out from the choruses,
  hero words and spelled letters.
- `strobe`: from `from` to `to` the state loops through `loop` (0, 1, 2). Only when asked for.
- `devices`: drawn devices on instrumental hits.
- `impacts`: song seconds of the big hits. Given, they are the style's hits instead of the hero words.
- `chains`: words that, sung several times in a row, get a screen each. Those screens take turns inverted.
- `screens`: changes to single screens, by line id and word index.
- `icons`: the song seconds the icon slots are bounded by.

Read `rumble/build.ts` for every field's exact meaning.

## Parts

A part is a piece of a style another style may use. `types.ts` defines two kinds. A style lists the ones it
offers in its card's `parts` and in its default export's `parts`.

- `heroEffect`: a component that draws one hero word over its life. Its props are `HeroEffectProps`
  (`text`, `x`, `baseline`, `size`, `family`, `start`, `end`, `t`, `colours`, `options?`).
- `layout`: `(lines, region, measure) => PlacedUnit[]`. The type exists, and no style offers it yet.

`comet-streak` offers `heroEffect` (it is `CometHero`). `kinetic` takes it with the option
`heroEffect: 'comet-streak'`:

```ts
const score: TypeScore = { default: ['kinetic', { heroEffect: 'comet-streak' }] };
```

`TypeScore` finds the named style's `heroEffect` part (`withHeroEffect` in `sections.ts`) and hands it to the
style as `options.heroEffectPart`. Naming a style that has no `heroEffect` part is an error. `mm typo check`
also fails when a card lists `heroEffect` but its `index.tsx` never mentions it.

## Adding a style

Every step is a command. `mm` is `node apps/studio/bin/mm.mjs`, run from the checkout's root.

1. **Start it** from the template:

   ```bash
   mm typo new <id> --name="<Name>"
   ```

   It copies `_template` to `src/typokinetics/<id>/` and its test to `scripts/typokinetics/<id>.test.ts`, with the id
   and name filled in. The copy is a working style (a plain line that fades). It refuses an id that is there already,
   an id that is not lower case letters, digits and dashes (starting with a letter), and no name.
2. **Write the card.** `about` in plain words, words only from `traits.json`, each option named by its real path into
   `DEFAULTS`.
3. **Tests first.** The test file calls `conform('<id>', { plan, boxesAt, optionsOf, DEFAULTS })` (below); add the
   style's own cases under it. Run it: `node --experimental-strip-types --no-warnings=ExperimentalWarning --test
   apps/studio/scripts/typokinetics/<id>.test.ts`.
4. **Build** `options.ts` (the options, `DEFAULTS`, `optionsOf`), `plan.ts` (`plan` and `boxesAt`) and `index.tsx`
   (draws the plan at the frame, inside `RegionClip`). Keep the rules above.
5. **Fonts.** For an ordinary font, load it from Google Fonts by name with the kit's `loadGoogleFont(name, { weight, style })`
   (it gives the CSS `family` at once and `ready`, for `useFontsReady`, which holds the render until the font is
   there: measure only after). The template does this. For outlines, run `mm typo glyphs <id> --fonts=<folder of font
   files>`. It keeps only a font with an open licence that has the whole basic Latin set, and says why it left any
   other out. Commit `glyphs.json`, never the font files. List every font in `LICENSES.md`.
6. **Put it on the list:** `mm typo index`. It writes `list.ts` and `registry.ts` again from the folders.
7. **Check it:** `mm typo check`. It reads every card, checks that `list.ts` and `registry.ts` are what `mm typo index`
   would write, checks the plain cases of the import rule (rule 1 says which), checks `sample.json` is there, and
   checks `LICENSES.md` is there when the folder has a `glyphs.json` or font files. Errors end with exit code 1. A
   style with no sample video in its card, or no `suits`, is a warning only.
8. **Check the types:** `mm type-check --studio` (from a worktree or a pull request branch, always with `--studio`).
9. **Make its demo:**

   ```bash
   mm typo demo <id> [--base=typo-comet-streak] [--picture=dark|light]
   ```

   It makes `projects/typo-<id>` in your workspace (`mm workspace` says where) as a clone of the base demo project (an
   APFS clone: it takes no room until a file changes), its lyrics layer playing `{ default: '<id>' }`. Only the
   project's folder is cloned, never its renders. It hands the base's `COVER` to the lyrics (the styles' `artwork`) and,
   when the base has a subject layer, its props too (as `const SUBJECT`, so the artwork has the subject over the plate;
   when it can't read them, a `Note:` says the styles get the plate only), and adds a lyrics layer behind the subject. It adds a `TypePicture` layer under the
   lyrics: `--picture` says what
   the base's artwork is as it comes (default `dark`), and the layer inverts it when the style's `picture` wants the
   other kind. A demo already there is left alone, and it says so. A base is a hand-built project with `const SLUG`,
   `const SCORE: TypeScore` and a layer drawing that score (typo-comet-streak is one, and so is every demo).
10. **Look at it:**

    ```bash
    mm typo contact <id> --project=typo-<id> --from=<seconds> [--seconds=10] [--burst=<seconds>]
    ```

    It renders those seconds of the project at half size and writes `out/<slug>/typo-contact/<id>.jpg`, 1600 px wide,
    four frames a row: three rows of 12 frames spread over the stretch (its first and last among them), then three
    rows of 12 frames in a row at 15 fps from its busiest second (the second with the most change from frame to
    frame, which may be the picture's, not the type's), or from the song time `--burst` names. Each frame has its
    song time on it. It prints the render's time and the sheet's path. An earlier sheet or
    clip is kept beside it as `<name>.v<n>`, never written over. Read the sheet beside the reference clips' sheets.
11. **Make its sample** when it is done:

    ```bash
    mm typo sample <id> --project=<slug> --from=<seconds> [--seconds=9]
    ```

    It renders those seconds of the project, writes a 960 wide H.264 file under 4 MB and a poster picture to
    `out/<slug>/typo-sample/`, and uploads nothing. Add the links to the card's `sample` only after the files
    are uploaded.
12. **Test it all:** `npm run test:engine -w studio` runs the shelf's tests and every style's, three test files at a
    time (`--test-concurrency=3`: every file plans whole songs, and more at once runs a small machine out of memory).

### The conformance tests

`scripts/typokinetics/conformance.ts` has `conform(id, { plan, boxesAt, optionsOf, DEFAULTS }, { bleeds?, variants?, allows? })`. It
registers the tests every style passes, in node, with no browser:

- the card parses, its id is the folder's, and every option name is a real path into `DEFAULTS` with that default
- `optionsOf` merges one level deep and leaves `DEFAULTS` as they were
- every choice of every card option plans and draws, and a value of the wrong kind or an unknown choice does not
  throw: `optionsOf` only merges, `plan` falls back to the default's behaviour (`likeDefaults` in `options.ts` does it
  for values of the wrong kind; choices and ranges are the style's to check)
- every box is inside the region at 40 times, for three regions: the full frame, the right half, and 300 × 200
- a bare manifest (no beats, no sections, no onsets) and lines with no section: it plans and draws, the same every time
- a song with no word times shows every line for its whole time, and every letter of it over that time
- a 20-word line in a 300 × 200 region stays inside it, and its words do not lie on top of each other
- two lines whose times overlap, then 20 seconds with no line: no crash, no word left over in the gap
- a Telugu and a Japanese word are drawn as written (the font's fallback draws them on the page)
- nothing shows before the song's first frame (no word already half in at frame 0), and nothing on its last frame
- lateness never grows (rule 9): every word is first drawn by its start + 0.2 s and a frame, on a verse, a fast verse,
  a chant and two runs of 20 lines
- the part bound, through the shelf (rule 8): as one part of a score of two, split every line and every two lines,
  nothing of it is drawn inside the other part's windows

What a style draws is read from its pure half:

- `plan({ lines, region, options, manifest, fps, measure })` works everything out once. `options` are already merged
  (`optionsOf`); `measure(text, size)` is a text's width (the page's real one in the scene; in the tests a stand-in,
  0.55 × the size a character, the same on every machine); `fps` is the video's; `manifest.audio.duration` is where
  the song ends.
- `boxesAt(plan, t)` is what it draws at song time t, in frame pixels: one box a piece of text that shows (a row, a
  word, a letter): the upright box around that text as it is laid out at that moment, its move, turn and scale
  applied, before any blur or glow; `[]` when nothing shows (not arrived, gone, faded out).

From "every box is inside" on, the tests run on the defaults and again on each of `variants`
(`conform(id, style, { variants: [{ variant: 'stack' }, …] })`): the score options that reach each look the style has
besides the default, one a row of the builder's member → setting table. Their names carry the variant's number and
options.

A style whose look crops its type at the region's edge on purpose (giant cropped letters) passes `{ bleeds: true }`. It
skips only the checks that every box is inside the region.

A style whose look uncovers a word over time (a sweep, a written stroke), so the word is boxed whole a little after
its line first shows, names the exception in its own test file: `{ allows: { late: { why, by } } }`, with the room in
seconds and the reason in words. `conform` fails an exception with no reason, and the test's name carries it. There
is no other way out of a test.

## `mm typo`

```
mm typo [list]                         one line a style
mm typo show <id>                      a style's card in words, and where its folder is
mm typo check                          what is wrong or missing on the shelf (exit 1 on a problem)
mm typo index                          writes list.ts and registry.ts from the style folders
mm typo glyphs <id> --fonts=<folder>   outlines of a folder's fonts for a style
mm typo new <id> --name="<Name>"       a new style from _template, and its test file
mm typo demo <id> [--base=typo-comet-streak] [--picture=dark|light]
                                       its demo project, projects/typo-<id>
mm typo contact <id> --project=<slug> --from=<seconds> [--seconds=10] [--burst=<seconds>]
                                       a contact sheet of 10 s of it, out/<slug>/typo-contact/<id>.jpg
mm typo sample <id> --project=<slug> --from=<seconds> [--seconds=9]
```

`mm typo glyphs` also makes a style's icon outlines when the folder has an icon font (a font with no Latin
letters) and the style's `styles.ts` names `ICON_CHARS`.

## The styles

### kinetic

The engine's `KineticLyrics` as a shelf style. Screens alternate between two columns inside the region. Options
are those of `KineticLyrics` (`size`, `fonts`, `colors` ...) and `heroEffect`. The video's `colours`, when given,
set the caps, the hero metal and the ornament.

### comet-streak

From Aim (Ishida). Words land one by one. A hero word (a `<b>` mark, a run of them is one hero) is drawn by a
comet of light. Options (see `comet-streak/timing.ts` for all of them): `size`, `heroScale`, `comet.speed`,
`comet.approach`, `comet.tail`, `font`, `gap`, `hold`. Its `hits` are the moment each hero comet lands. It
offers `heroEffect`.

### rumble

From Pump It Up. Whole words flashed a screen at a time, each in its own hand-drawn lettering, worked out from the lines so the same song always gets the same look. Options: `ink`, `paper`, `invertedInk`, `invertedPaper`, `allCaps`, `draws`
(`words` or `side icons`), and `direction`. Its `hits` are the hero screens' starts, or the direction's `impacts`.
It publishes `rumbleState` and `picture` from it. It needs the picture inverted with that state: a storyboard does it by
itself, a hand-built video with `TypePicture` (or `scorePicture`, or `rumbleState`).

`rumble/glyphs.json` is about 1.9 MB. The style loads it the first time it draws (the render waits for it), so a video
that never draws rumble never loads it. Fonts are listed in `rumble/LICENSES.md`.
