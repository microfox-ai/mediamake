# Typokinetics

A typokinetic is a style of lyric motion: a whole lyric scene with its own rules. It is given timed lines
and a region of the picture, and it draws the words inside that region.

This folder is the shelf of them. Each style has a folder and a card. A video picks a style for each part
of the song, and the shelf plays them. Nothing here is tied to one song.

The styles on the shelf now:

| id | what it does |
| --- | --- |
| `kinetic` | A few words a screen. Small spaced capitals rise in as each word is sung. The marked word stands big in gold metal. |
| `comet-streak` | A small line builds word by word. Each hero word streaks in like a comet and settles with a flare. |
| `rumble` | Whole words flashed a screen at a time, each in its own hand-drawn lettering that boils from frame to frame. |

`mm typo` lists them. `mm typo show <id>` prints a card in words.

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
  card.json     the card
  sample.json   a few timed lines, for a preview with no song picked ({ "lines": [...] })
  LICENSES.md   every font the style uses (required when it has font outlines or font files)
  glyphs.json   (only a style that draws its own letter outlines) the outlines, made by `mm typo glyphs`
```

A style may add any other files in its own folder (rumble has `build.ts` and `styles.ts`). A folder whose name starts
with `_` is not a style: `mm typo` leaves it out.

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
};
export type PictureWant = 'light' | 'dark' | null;
```

`hits` and `picture` are explained under "Hits and states", `parts` under "Parts".

## What a scene gets

```ts
export type TypokineticProps<O = Record<string, unknown>> = SceneProps<{
  lines: LyricLine[];
  region: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  options: O;
}>;
```

- `lines` are only the lines this style draws. Times are in song seconds.
- `region` is `{ x, y, width, height }` in picture pixels. It is the only place the style may draw.
- `fonts` is the video's font set. A style with its own lettering can ignore it.
- `colours` is `{ word, hero, accent? }`, taken from the artwork. A style may ignore it.
- `options` are the style's defaults with the score's options on top.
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
   `../region`, `../random`. `import type` is allowed from anywhere in the engine. Only `kinetic` also imports
   `../../mediamake/KineticLyrics`.
   `mm typo check` catches the plain cases, not all of them. It reads each `import ... from` and `export ... from`
   line of a style's files and fails one that names anything other than `react`, `remotion`, a package starting
   `@remotion/` (any of them, not only the ones the editor allows), `@mediamake/engine`, a path starting `./`, the
   kit (`../../kit`) or a file one folder up (`../x`). It does not read `import()` or `require`, and it lets through a
   path like `./../../x` that starts `./` and leaves the folder. Keep to the rule yourself.
2. **A style draws only inside its region.** `region.tsx` has `RegionClip`, which clips what the style draws to the
   region and fades it (the type, not the picture) across a margin at each edge, so type is not cut off in a straight
   line. All three styles draw inside it.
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
   object one level down, in one place, with a test (`cometOptions`, `rumbleOptions`, `kineticOptions`).
7. **Pure helpers are plain `.ts`.** A file a node test imports has no JSX, touches no DOM at import time, writes
   `.ts` in its imports and uses `import type` for types.

## How a video uses styles

### `TypeScore`

`TypeScore.tsx` is the scene a video draws. Its props:

```ts
export type TypeScoreProps = { score: Score; region?: Region; fonts?: FontSet; colours?: TypeColours };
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
all. Where two styles meet, each finishes its own exit.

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

1. **Make the folder** `src/typokinetics/<id>/` with `index.tsx`, `card.json` and `sample.json`.
   Write `index.tsx` as a `Scene` plus `defaults`, and export `{ Scene, defaults } satisfies Typokinetic<Options>`
   (add `hits` and `parts` if it has them). Keep the rules above.
2. **Write the card.** Use only words from `traits.json`. Name each option by its real path.
3. **Fonts.** For an ordinary font, load it from Google Fonts by name with the kit's `loadGoogleFont(name, { weight, style })`
   (it gives the CSS `family` at once and `ready`, for `useFontsReady`). For outlines, run
   `mm typo glyphs <id> --fonts=<folder of font files>`. It keeps only a font with an open licence that has the
   whole basic Latin set, and says why it left any other out. Commit `glyphs.json`, never the font files. List
   every font in `LICENSES.md`.
4. **Put it on the list.** Run `mm typo index`. It writes `list.ts` and `registry.ts` again from the folders.
5. **Run `mm typo check`.** It reads every card, checks that `list.ts` and `registry.ts` are what `mm typo index`
   would write, checks the plain cases of the
   import rule (rule 1 says which), checks `sample.json` is there, and checks `LICENSES.md` is there when the folder
   has a `glyphs.json` or font files. A style that loads Google Fonts by name has neither, so the check does not ask
   for its `LICENSES.md`: write it anyway (rule 5). Errors end with exit code 1. A style with no sample video
   in its card, or no `suits`, is a warning only.
6. **Make a demo project** in your workspace (`mm workspace` says where) that draws the style with `TypeScore`,
   on a real song. Never write one under `apps/studio/projects`.
7. **Compare it side by side** with the video it came from: render the same 10 seconds from both and look.
   Give the words, sizes, timing and hits the same. A style with no origin is judged by eye on a song of its own.
8. **Make its sample:**

   ```bash
   mm typo sample <id> --project=<slug> --from=<seconds> [--seconds=9]
   ```

   It renders those seconds of the project, writes a 960 wide H.264 file under 4 MB and a poster picture to
   `out/<slug>/typo-sample/`, and uploads nothing. Add the links to the card's `sample` only after the files
   are uploaded.
9. **Check the types** with `mm type-check`. From a worktree or a pull request branch, use `mm type-check --studio`.
10. **Test it.** The shelf's tests are `scripts/typokinetics.test.ts`, and a style's own are
    `scripts/typokinetics/<id>.test.ts`; `npm run test:engine -w studio` runs them all.

## `mm typo`

```
mm typo [list]                         one line a style
mm typo show <id>                      a style's card in words, and where its folder is
mm typo check                          what is wrong or missing on the shelf (exit 1 on a problem)
mm typo index                          writes list.ts and registry.ts from the style folders
mm typo glyphs <id> --fonts=<folder>   outlines of a folder's fonts for a style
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
