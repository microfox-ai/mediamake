---
name: make-remotion-animation-styles
description: Make one short shot (about 5 seconds, 9:16 by default) drawn in many animation styles, all in code on a canvas in the MediaMake studio (Remotion), and optionally cut them into a reel with a title, a numbered list, one card a style, a voice and a call to action. The shot's action is built once, as a pure function of time, and each style only repaints it, so every clip shows the same moment. It comes with ten styles (Madhubani, Ink Wash, Shadow Puppet, Paper Cut-out, Stained Glass, Anime, Warli, Blueprint, Ukiyo-e, Miniature Painting) and takes new ones. Each style is a look of one project, checked on stills, compared in labelled grids and rendered with mm render; reviewed through revise-video. Use when the user says "make this shot in 10 animation styles", "the same scene in different art styles", "animation styles reel", "draw it as Madhubani / ink wash / Warli / ukiyo-e / stained glass / blueprint …", "a canvas animation in Remotion", "add a style to the styles project", "/make-remotion-animation-styles", describes a tiny scene and asks for it in several looks, or asks to change a project built with this skill's engine. Not for a hand-painted cartoon with a story and a character who acts (make-painted-cartoon), kinetic type (make-kinetictype), lyric videos (make-lyrics-video, make-waveform-lyric-video), footage edits (make-video-music-remix) or still pictures (create-thumbnail, create-music-poster). New user feedback goes in your notes (mm notes add), never in this file.
metadata:
  version: 0.2.0
  depends-on: revise-video
---

# make-remotion-animation-styles

One shot, many styles. A few seconds of action are built once, then painted again and again: as a
folk painting, a woodblock print, a blueprint. Everything is code on a canvas, rendered by the studio.

What makes it work is one split, kept strictly:

- **The shot** says where everything is at every moment: positions, angles, sizes, and the one **key
  moment** the action is timed to (a hit, a landing, a reveal). It has no colour and no texture.
- **A style** says how that is painted. It has no timing and no positions of its own.

Because every style reads the same shot, the key moment lands on the same frame in all of them. That is
what lets them sit side by side in a grid, or follow each other in a reel, and read as one moment seen
ten ways. A style that nudges the timing or moves a part "because it looks better here" breaks that for
every other clip, so fix the shot instead and every style gets the fix.

The skill carries its own engine (`engine/`, imported as
`@mediamake/skills/make-remotion-animation-styles/engine`): `styledShot` makes the project; `rng`,
`stepped`, `texture` and `safeZone` are the helpers a style paints with; and its geometry helpers
(`Pt`, `Poly`, `trace`, `smooth`, `mix`, `quad`, `ellipse`, `bounds`, `inflate`, `noise` and a few
more, in `engine/geo.ts`) are what a shot builds its outlines with and a style lays them down with.
`scripts/sheet.mjs` shoots one style's stills and joins them into one picture to look at.

## Before anything

1. Read your notes: `mm notes make-remotion-animation-styles`.
2. Read [styles.md](styles.md) whole: the ten styles, each as the same seven lines, and what makes a
   style read as itself.

## First: check the MCPs

| MCP | Need | Used for | Without it |
|---|---|---|---|
| `mcp/elevenlabs` | optional | The reel's voice lines (`text_to_speech`, paid: ask with the price) | A silent reel, or the user's own recording |

Look for the tool named above (`mcp__<name>__<tool>` in Claude Code; a connector added in the Claude
app has a random prefix, so match on the tool's name; load deferred ones with ToolSearch). It matters
only when the user wants the reel with a voice. In a cloud session the voice is `mm voice`.

## 1. Ask first

Put these together, as choices, and skip what the user already said. They are the questions that cost
a round when skipped.

- **The shot.** Who or what is in it, and what happens, in two or three sentences. A good shot is one
  action with a wind-up, a key moment and a reaction: something dives and strikes, something lands,
  something opens.
- **The key moment.** What it is, in the user's words. Everything is timed to it.
- **A reference.** A picture or a video of the subject, or of a style they want matched. With one, it
  is the standard: build to it and compare side by side.
- **Length and frame.** 5 seconds, 1080×1920 at 30 fps unless they say otherwise.
- **Which styles.** All ten, a pick, or new ones of their own (styles.md › A new style).
- **Clips only, or the reel too.** For the reel: the title's words, the call to action's words, a
  voice or silent, music or none.
- **For whom.** The channel it is for: its brand kit gives the reel its colours and fonts, and says
  where the finals are delivered.

The shot is short, so nothing is pitched as look previews first: the first style built is the preview.

## 2. Set up the project

`mm workspace` says where `projects/` is. A shot with no sound is a silent project:

```bash
mkdir -p <projects>/<slug>/input <projects>/<slug>/video/styles
ffmpeg -f lavfi -i anullsrc=r=48000:cl=stereo -t <seconds> -c:a pcm_s16le <projects>/<slug>/input/silence.wav
echo '[]' > <projects>/<slug>/input/lyrics.json
mm prepare <slug>
```

The silent track's length is the shot's length: change it and prepare again to change the shot's
length. When it is for a channel, register it too: `mm media production new <slug> --channel=<channel>`,
and start its run in that channel's project (`mm space` lists them):
`mm run start <project> <slug> --skill=make-remotion-animation-styles`, then `mm run save` as each
step of the run sheet below ends. A shot made for no project has no run record: say so when you
report.

`video/index.tsx` is the whole project:

```tsx
import { styledShot } from '@mediamake/skills/make-remotion-animation-styles/engine';
import { pose } from './shot';
import { inkWash } from './styles/ink-wash';

export default styledShot({ id: '<slug>', pose, styles: [inkWash], show: 'ink-wash' });
```

`show` is the style being worked on: `mm stills` draws it, since a still can't name a look. A render
names its own (`--look=<id>`). `width`, `height` and `fps` change the frame from 1080×1920 at 30.

Every check in this skill is a still or a render. The Remotion editor and live review
(`/video-revision?live=<slug>`) can't load a skill's own engine, so they can't open the project:
don't offer either.

## 3. Build the shot, once

`video/shot.ts` holds everything the styles share. Write it before any style.

- **The timings, as named constants**: when the wind-up starts, the key moment, when the reaction ends.
  Put the key moment about two fifths of the way in (2.0 s of 5): early enough to leave room for the
  reaction, late enough for the wind-up to read.
- **`pose(t)`**: one pure function from a second to the whole shot at that second: each part's place,
  angle and size, how far any burst or shake has got. Same `t`, same answer, always. No clock, no
  `Math.random`, nothing remembered from the frame before: frames render out of order, on several
  workers, so a frame can only depend on its own time.
- **The shapes, as outlines**: functions that give each part's path or points at a pose, with no fill
  and no stroke (`Poly` and the geometry helpers in the engine). Styles colour them, cut them into
  glass pieces or rebuild them from triangles; they don't redraw them from nothing.
- **Every part has a role**: its outline comes with a name for what it is (a hull, a wing, a flag).
  A style picks its paint by role, never by guessing from a shape's size or place.
- **The points a style may point at**: the place of the key moment, the ends of whatever could be
  measured, the mover's whole path from start to end. A style that labels, measures or traces
  (callouts, a dimension line, a dashed flight path) reads them from the shot, so they stay on the
  thing as it moves.
- **Give the action its parts**: an anticipation just before the key moment (a flare, a crouch, a pull
  back), the key moment itself, the reaction of whatever was hit, a follow-through, and one secondary
  thing that reacts a beat late (a flock scattering, dust, a flag). A shot with only the key moment
  looks like a slideshow in every style.

Check the action before any paint, with a plain style (flat shapes on one colour, kept as
`video/styles/blockout.ts`):

```bash
node <this skill's folder>/scripts/sheet.mjs <slug> blockout <before>,<the key moment>,<after>
```

It makes `blockout` the style `show` names, shoots those three frames
(`mm stills <slug> <seconds> --only`, half size) and joins them into one picture,
`out/<slug>/sheets/blockout.jpg`. A later sheet of the same style is kept beside the earlier one, so
two rounds can be compared. The first stills after a change to the code sometimes fail once: the
script tries again by itself, and so should you when you run `mm stills` by hand.

Look at the sheet. The action has to read in flat shapes, at phone size, on the first viewing. If it
doesn't, no style will fix it.

## 4. Paint the styles, one at a time

One file a style, `video/styles/<id>.ts`, exporting a `ShotStyle`: its `id` (the look id in
styles.md), its `name`, a `step` when it moves on drawings, and `draw(ctx, shot, frame)`.

For each style, in turn:

1. Read its lines in styles.md again. They are its limits: paint inside them.
2. Write it and add it to `styles` in `video/index.tsx`.
3. A sheet at the same three moments as step 3 (`sheet.mjs <slug> <style id> <seconds>`, which makes
   it `show`). Look at it and fix the look now: stills take seconds and renders take minutes.
4. Move to the next style only when this one reads as itself in a still.

A change to a helper that several styles share, or to the shot, is a change to every style that uses
it: shoot those styles' sheets again before showing anything.

What every style holds to:

- **Chance is seeded.** Speckle, scatter and wobble come from `rng('<a name>')`, so a frame is the
  same on every render. A wobble that changes with each drawing puts `frame.drawing` in the seed.
- **Stepped styles hold time, they don't skip frames.** Set `step` (12 for stop motion, 8 for a
  wobbling hand line): the engine then poses the shot on those drawings. Something that should stay
  smooth inside a stepped style (a lamp's flicker) reads `frame.time`.
- **Textures are painted once.** Paper grain, woodgrain and the like go through `texture(key, …)` and
  are drawn over the finished frame. Painted fresh on every frame they crawl, and they cost the render
  its speed.
- **The whole frame is in the style**: the background, the key moment's effect, the border.
- **Words sit in the safe zone.** `guides: true` on `styledShot` draws the zone over the frame while
  you check; take it off before any render the user sees. Check the key moment's still too: an
  effect that grows or shakes a word (a stamp landing, a burst) can push it out of the zone for a
  few frames.
- **A style that writes loads its font first**: `loadFont` from `@remotion/google-fonts/<Font>`, with
  the weight and the subset its script needs, and `ready: () => font.waitUntilDone()` on the style,
  so the first frame doesn't draw in a fallback font.
- **Real things get real facts.** A label, a measurement or a name written into a style (Blueprint's
  dimensions, a title column) is true for a real subject, and the same all through the shot.

## 5. Show the styles

Every look on the same stretch, in one labelled grid, up to four at a time:

```bash
mm render <slug> --look=<id>,<id>,<id>,<id> --frames=0-<last frame>
```

It writes each look's clip to `out/<slug>/looks/<id>.mp4` and the grid beside them, and prints the
review link. A grid of four heavy styles can take several minutes: say so before starting.

Before giving the link, check what a computer can tell:

- One frame of each grid from before, at and just after the key moment: every tile painted, none
  black, each label on the right style, and the key moment on the same frame in every tile.
- revise-video's preflight on each grid (`mm preflight <slug> --video=<the grid>`). It notes that the
  sound track is silent. That is meant, since the shot has no sound until a reel is built: answer
  the note as intended (`--intended=<the note> --why="a silent shot"`) and fix anything else it finds.

Then hand over to **revise-video** with the links: it runs the review, waits for the user's revision,
and its comments come back here. With the links, tell the user:

- which styles are in each grid, in the order of its tiles: the grid writes each look's id over the
  top-left corner of its tile and cuts a long id short;
- that the label hides whatever a style puts in that corner (a title block, a name column), in the
  grid only, and that the look's own clip shows it.

A comment on a style is fixed in that style's file. A comment on the action is fixed in `shot.ts`,
and then every style is shown again, since all of them changed.

## 6. Render the final clips

Once, after the user signs off on the styles:

```bash
mm render <slug> --look=<id> --crf=16        # one style's clip, full size → out/<slug>/looks/<id>.mp4
```

One look after another: renders share one render slot on the computer. A heavy style can take
several minutes for a few seconds of video: say so before starting ten of them. A look rendered again
takes its clip's file name, so before a new round copy the set the user approved into
`out/<slug>/clips/v<N>/`: an earlier round is never lost.

Clips only: this is the end. Deliver them to the channel's folder when the user approves
(`mm media deliver`).

## 7. The reel

Only when the user asked for it. Read [reel.md](reel.md) first: what is on screen, the timing, the
sound, and how it is built.

1. Work out its length from the cards (reel.md › Timing) and tell the user the plan in a few lines:
   the order of the styles, the title, the call to action, the length.
2. Make the project `<slug>-reel` as in step 2, with a silent track of that length, and copy the final
   clips into its `input/clips/`.
3. Build it from one list of styles, so the list, the cards and the voice can't drift apart.
4. **The voice**, when they want one: write the lines (reel.md › Sound), show them with the price and
   the voice (the channel's own when its brand kit has one), and make the takes only after the user's
   yes. One file a line, in the reel's `input/voice/`. Have the user listen before they are built in.
5. Preview it (`mm render <slug>-reel --preview`), run `mm preflight <slug>-reel`, then hand over to
   revise-video. The master is rendered once, after sign-off (`mm render <slug>-reel`), and delivered
   when the user approves it.

## Another subject, the same styles

A new shot is a new project with its own `shot.ts`, built on the engine's geometry helpers rather
than a copy of the last project's. The style files are the part worth keeping, but
they were written against one shot's parts, so they are a starting point to adapt, not a drop-in: copy
them, then repaint each against the new shot's parts and check it on stills as in step 4. Never edit
the first project's styles to fit the second.

## Where it runs

What each step needs, so it runs in the cloud or on a device (the words: render, key:<name>, mcp:<id>,
app:<name>, browser:<site>[/<account>], media:library; `nothing` for none). The space's page reads the
keys from here. A cell holds only those words, or yes or no: notes go under the table. "Without it" is
what a place that lacks the need does instead, or "a to-do …" when the step has to wait for one that has it.

| Step | Needs | A person's yes | Safe to repeat | Without it |
|---|---|---|---|---|
| 1. Ask first | nothing | no | yes | - |
| 2. Set up the project | nothing | no | yes | - |
| 3. Build the shot, once | `render` | no | yes | a to-do: shoot the stills on a place that renders |
| 4. Paint the styles, one at a time | `render` | no | yes | a to-do: shoot the stills on a place that renders |
| 5. Show the styles | `render` | yes | yes | a to-do: render the grids on a place that renders |
| 6. Render the final clips | `render`, `media:library` | yes | yes | the clips stay in the project's out folder |
| 7. The reel | `render`, `mcp:elevenlabs`, `media:library` | yes | yes | a silent reel, or the user's own recording |

Steps 3 to 6 cost nothing. Step 7's voice spends ElevenLabs credits: the takes are made only after
the user has seen the lines and the price, and a take that exists is reused, not made again. In a
cloud session the voice is `mm voice` with the environment's key. The media library is needed only to
deliver finals to a channel's folder and to find music for a reel; a cloud session hands its files
over with `mm cloud deliver`.

## Feedback log

New lessons go in your notes, outside this skill's files. Read them before planning:

```bash
mm notes add make-remotion-animation-styles "<what the user said> → <the rule>"   # a new lesson, dated for you
mm notes make-remotion-animation-styles                                           # your notes for this skill
```

A lesson is a general rule, true for the next shot on another computer. Taste for one production goes
in its `projects/<slug>/prefs.md`.
