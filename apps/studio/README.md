# studio

Where MediaMake's videos are made, in Remotion: lyric videos, waveform videos, music remixes and
their shorts, anime music videos, kinetic type, posters, thumbnails and brand kits. The skills in
`.agents/skills/` drive it from Claude Code (`make-lyrics-video`, `make-video-music-remix`, …).
It was `apps/lyrics_videos` until November 2026.

Its scripts run from any folder as `mm <command>` (`mm help` lists them). Run `npm run mm -- link`
once from the repo root to put `mm` on your PATH; until then, `npm run mm -- <command>` from the
repo root does the same. `mm update` brings the checkout up to GitHub without losing your edits (then
`npm ci`, `mm migrate` and `mm doctor`), and `mm doctor` checks this machine: Node 22.6 or newer, uv
and the Python 3.12 it runs cutouts and `mm analyze` on (rembg's onnxruntime has no build for the
newest Python), ffmpeg, yt-dlp (installed with Homebrew or winget, and updated when it is old), the
dependencies, the built engine and presets, the render browser, git, your workspace and library, and
an ElevenLabs key (`--fix` repairs what it can).

The Python scripts that carry their own packages (`# /// script`: `scripts/matte.py`, `amv-drums.py`,
analyze-video's `segregate.py`, …) run as `mm py <script> [args]`: `uv run --script` on the newest
Python their `requires-python` allows, named by path, since some Windows computers' uv can't find a
Python by its version (`tools/uvpython.mjs`). Every Python an `mm` command starts runs in UTF-8
(`PYTHONUTF8=1`): on Windows, Python before 3.15 writes a pipe in the ANSI code page, which has no ✔.

Your projects, renders and brand kits belong outside the checkout, in your workspace (below).
`mm migrate` shows what would move there; `mm migrate --yes` moves them. After pulling the rename it
also brings what git left in `apps/lyrics_videos` (git only moves the files it tracks).

### Where your work lives: the workspace

This folder is the framework. What you make (projects, renders in `out/`, brand kits, thumbnail jobs,
overlays, notes, skill variants, extensions) is your workspace, and `mm workspace` says where each
folder is on this machine. Every script, `mm preview`, the renders, the mediamake app's dev routes
and the Python analysis ask `scripts/workspace.ts` (or its twins: `analysis/workspace.py`,
`apps/mediamake/lib/remotion-editor/server/workspace.ts`) where to look.

- Until a workspace is set, projects, `out/`, `brands/`, `thumbnails/jobs/` and `overlays/` stay
  here in `apps/studio`, as they always were; `notes/`, `skills/` and `extensions/` are in
  `~/MediaMake`. `mm` and the session-start check remind you to move them.
- `mm migrate` (a dry run, then `--yes`) moves them into `~/MediaMake` and sets `"workspace"` in
  `~/.mediamake/config.json` (next to `library`; `MEDIAMAKE_WORKSPACE` overrides it for one shell).
  Then every folder is inside it, laid out like this one: `~/MediaMake/projects/<slug>`,
  `~/MediaMake/out/<slug>`, `~/MediaMake/thumbnails/jobs/<job>`. Pulls, branch switches, `git clean`
  and fresh clones can't touch your work there, and every worktree of the repo sees the same work.
  - It is a rename on one disk, so it takes a moment. When your home folder is on another disk than
    the checkout, the workspace is `MediaMake/` next to the checkout instead (the library's clones
    need one disk too); `--to=<folder>` names another, or moves the workspace you have.
  - Files git tracks stay (the `sample-pulse` example, which is also copied to the workspace so it
    renders there). Each folder it empties keeps a `MOVED.md`.
  - The media library's catalog, your text files (job JSON, notes) and links that name the old folders
    are pointed at the new ones. `.claude/settings.local.json` lists the workspace in
    `additionalDirectories`, so Claude Code sessions started in the repo can open it.
- Your code imports the engine by name, wherever it is: `@mediamake/engine` (the kit: `defineProject`,
  `layer`, the hooks) and `@mediamake/engine/<name>/<file>`, e.g. `@mediamake/engine/lyrics`,
  `@mediamake/engine/remix/edl.ts`, `@mediamake/engine/logos/kit`. `engine.json` names each folder
  (`mm engine` lists them) and holds the engine's version; the bundles, TypeScript (`tsconfig.json`
  `paths`), Node (`scripts/workspace-node.ts`) and the editor all read it (`scripts/engine.ts`).
  - Each project records the engine it was made with in `input/project.json` (`"engine": { "version",
    "commit" }`): `mm prepare` and its first `mm render` write it. A change to the engine that would
    break a project that worked bumps the major version.
  - A project made with another major version renders with its own engine (`scripts/engine-pinned.ts`):
    `mm render`, `mm stills` and `mm preview <slug>` run the pinned commit's `mm`, from a kept checkout
    of it in `~/.mediamake/engines/` (a git worktree, made the first time and reused; it shares this
    checkout's packages when they are the same, and installs its own when not). An approved video
    re-renders as it was approved. `--engine=current` renders it with this engine instead, to see it
    there; `mm engine pin <slug>` then moves it over. `--engine=pinned` uses the pinned engine within
    a major too. A commit whose engine is this one renders here, with nothing checked out. It needs
    your work in the workspace (`mm migrate`). `mm engine` lists the kept engines and `mm engine prune`
    removes the ones no project pins.
  - Older code imports it by path (`../../../src/kit`). `mm engine codemod` (a dry run, then `--yes`)
    gives those imports their names and pins every project; `mm migrate` does the same. Until then
    they keep working: the bundles lay the workspace over this folder (`scripts/workspace-webpack.ts`),
    the workspace's `tsconfig.json` (`rootDirs`) and `node_modules` link do it for TypeScript and
    editors (`scripts/workspace-setup.ts`), and `scripts/workspace-node.ts` for Node and esbuild.
  - `mm type-check` checks the studio, then the workspace's projects.
- Logs, review links and the library keep naming files as the studio does (`out/<slug>/<slug>.mp4`),
  so they mean the same file wherever the workspace is.
- In code: take folders from `DIRS` in `scripts/paths.ts` (`DIRS.projects`, `DIRS.out`, …), never
  `apps/studio/projects` by hand.

The rest of this page is about lyric videos, the first kind it made.

**Requirements:** every project needs both

- **a song or recording**: length, beats and energy all come from it
- **`lyrics.json`, a timed transcription** of that audio: plain lyrics without timings won't work

`prepare` fails without them. This workspace is only for audio-first lyric videos. Videos that
aren't driven by a song need a different setup.

```
projects/<slug>/
  input/            what you provide (never edited by tooling)
    song.mp3        required: any audio file
    lyrics.json     required: timed transcription, lines in seconds (see below)
    project.json    optional: { title, artist, audio, sections }
    brief.md        optional: mood, palette, references
    *.png, *.mp4    optional: anything else, listed in manifest.assets
  analysis/         generated by analyze: stems, beat grid, envelopes, onsets, aligned words, QA plots
  manifest.json     generated by prepare: duration, beats, energy, lyrics, sections
  storyboard.md     the plan: section → scenes
  derived/          generated by derive-media: frame-ready crops and clips (from video/media.json)
  video/
    index.tsx       defineProject({ id: '<slug>', fps, width, height, layers })
    media.json      optional: images/clips to crop and transcode into derived/
    scenes/*.tsx    one scene per file
src/
  Root.tsx          discovers every projects/*/video/index.tsx (skips "_" folders)
  kit/              contract, hooks, timeline renderer, manifest schema
analysis/           Python (uv): stems, beat grid, CTC word alignment (see analysis/README.md)
scripts/            prepare, derive-media, stills, render
out/<slug>/         renders and stills (gitignored)
```

## Commands

From the repo root:

```bash
mm analyze <slug>                  # stems, beat grid, aligned words → analysis/
mm prepare <slug>                  # input/ (+ analysis/) → manifest.json
mm derive-media <slug>             # video/media.json → derived/ (16:9 crops, clips)
mm preview <slug>                  # Remotion Studio with one project (no slug: every project, each loads when opened)
mm stills <slug>                   # one JPEG per section, for a quick check
mm stills <slug> 12.5,40 --only    # just these seconds
mm render <slug> --preview         # a review render: 10 s around what changed, half size → out/<slug>/preview/
mm render <slug>                   # full MP4 into out/<slug>/<slug>.mp4 (+ <slug>.map.json): the master
mm benchmark                       # the fastest render concurrency on this machine, used by every render
mm map <slug> --video=<mp4>        # shot map for any other render
mm preflight <slug>                # machine checks before the user reviews a render
mm wait-revision <slug>            # wait until a revision is set to "Ready for Claude"
mm look-grid <a.mp4> <b.mp4> …     # 2–4 look previews side by side, labelled
mm loop-stats                      # rounds, notes and renders per video, from the review files
mm cleanup-out scan                # what fills the disk; clean, archive to a hard disk, restore (cleanup-out skill)
mm yt-grab @handle | <playlist|video URL> | --search "…" [--popular --limit 40 --out <dir>]
                                   # every video's title, description + transcript into one folder (yt-dlp; no key needed; research/<channel>/ style)
mm migrate [--yes] [--to=<dir>]    # your projects, renders and brand kits into your workspace (~/MediaMake), out of the checkout
mm golden check                    # fixed frames of fixtures/ vs origin/main (--against=<ref>): a refactor changed no picture
mm golden check --outside          # the same, with the fixtures in a workspace outside the repo
mm workspace                       # where your projects, renders, brand kits and notes are on this machine
mm notes <skill>                   # your lessons for a skill, outside the repo (add, list, promote as a PR: mm notes help)
mm type-check                      # the studio, then your workspace's projects (--studio: the studio only)
```

## Render

`mm render` needs a manifest (`mm prepare` first). The composition id is the slug.
Anything after the slug is passed through to `remotion render`. Output is
`out/<slug>/<slug>.mp4` in your workspace (`mm workspace`). A full render takes minutes.

Each render also writes `<slug>.map.json` beside the MP4: every shot from
`projects/<slug>/video/shots.json` with its ID and time range (one shot per lyric line when the
project has no shot list). mediamake's Video Revision screen (`/video-revision`) reads it to tag review
comments with shot IDs, and saves the comments in `<slug>.revisions/` next to the video.

### Previews: how a video is reviewed

A review round renders 10-second stretches, never the whole video: a half-size review of a 195 s
video took 6–7 minutes on the M3 Pro (Postcards from Tomorrow, Nov 2026), a 10 s stretch about half a
minute.

```bash
# the 10 s around what changed: every comment of the latest revision (its point or range), else the
# first hook or chorus. Half size, joined into out/<slug>/preview/<slug>.mp4 with its own map
mm render <slug> --preview

# around the shots, sections or seconds you name, or a stretch in song seconds
mm render <slug> --preview=h1.3,hook-2,1:23
mm render <slug> --preview=40-55
mm render <slug> --preview --seconds=6

# looks side by side: every look on the same stretch, in one labelled grid (out/<slug>/looks/)
mm render <slug> --look=A,B,C,D --preview=hook-1 --seconds=8
```

The preview's map keeps every shot's ID and where each stretch sits in the song (`stretches`, with a
marker at each join), so comments on a preview land on the right shots. The previous preview is kept
in `out/<slug>/preview/v<N>/`. Its review link is `?folder=<slug>/preview&video=<slug>.mp4`.

```bash
# the whole video at half size, into the main file (same review link and map): only when the user
# asks to review the whole thing
mm render <slug> --proxy

# the master, once, after the user signs off: thumbnails, upload packs and shorts come from it
mm render <slug>

# a slice, to check motion: frame numbers at the project's fps (0-299 is the first 10 s at 30 fps),
# into out/<slug>/clips/
mm render <slug> --frames=0-299 --proxy

# higher quality (lower CRF; Remotion's default is 18)
mm render <slug> --crf=16
```

Other flags pass through too (`--concurrency`, `--image-format=png`).
The full list is at https://www.remotion.dev/docs/cli/render. Every render is logged in
`out/<slug>/.renders.jsonl` (when, which file, scale, seconds, and the bundle and queue time).

### Why renders start fast

- **Kept bundles.** A project is bundled once and the bundle is reused until its code changes
  (`node_modules/.cache/mediamake/bundles/<slug>/`, with webpack's cache for it beside): a render of
  an unchanged project starts at once, and after an edit only what changed is rebuilt. `mm render`,
  `mm stills`, lyric shorts and the other scripts share it. `MM_BUNDLE=fresh` bundles anew,
  `mm bundle <slug>` makes it ahead of time. The bundles of the 8 projects used last are kept
  (`MM_BUNDLE_KEEP`).
- **One render at a time.** Renders from every session on this machine wait their turn
  (`~/.mediamake/render-queue/`), since two at once each take more than twice as long.
  `mm render-queue` lists them, `--no-queue` skips the wait.
- **Tuned for the machine.** `mm benchmark` renders the same 10 s at a few concurrencies and keeps
  the fastest in `~/.mediamake/render-tuning.json` (`mm benchmark <slug>` for a project heavy on
  footage); every render without `--concurrency` uses it. Previews, clips, looks and half-size
  renders are encoded with x264 `veryfast`, the master with Remotion's `medium`. On macOS, Remotion
  is told the memory macOS can really hand out (`scripts/mac-memory.cjs`), so it encodes while it
  renders and decodes footage on more threads.
- **Studio loads what you open.** `mm preview <slug>` opens Studio with one project; with no slug,
  each project's code and fonts load when its composition is opened.

### Cloud sessions

A project that needs nothing from your computer (pure code, or files it fetches itself) is built and
rendered in a Claude Code cloud session (claude.ai/code, a project thread, a routine), in the session's
own machine. Never on Lambda.

```bash
mm cloud                    # set the session up (safe to run again; the session-start hook does the quick part)
mm cloud status             # what is set up, changing nothing
mm render <slug> --preview  # renders here, as on a computer
mm cloud deliver <slug>     # the renders and the project's code → the project's shared files (or --to=<folder>)
```

`mm cloud` (`tools/cloud.mjs`) sets the workspace (`~/MediaMake`), installs what is missing (`npm ci`,
`@microfox/remotion`), links `mm`, and points renders at the machine's Chrome Headless Shell through a
wrapper that sends it through the session's proxy (`browser` in `~/.mediamake/config.json`; `mm` passes
it as `MM_BROWSER`). Your skills come from your space: add `<you>/mediamake-space` (and a project's
`<owner>/mediamake-<project>`, a linked item's `<owner>/mediamake-<kind>-<name>`) to the cloud
environment's repositories, so the session clones them beside this checkout; `mm cloud` links them into
the workspace and Claude, then checks the keys their run sheets name (`ELEVENLABS_API_KEY` for
`key:elevenlabs`, and so on): set them as the environment's variables. The space's page in the app (Set
up › Run it in the cloud) lists the repositories and the keys for an environment before you make it.
Skills linked during a session load in the next one; read their SKILL.md until
then. MCPs set up on your computer aren't there either: for a voice, `mm voice <slug> --text=<file>
--voice=<voices.json | voice id>` makes the take with the environment's `ELEVENLABS_API_KEY` (the first
run only says the characters and the credits left; `--yes` sends it), as `mm transcribe` does for the
words. A session's machine is thrown away afterwards: `mm cloud deliver` copies the renders and the
project's code (no analysis or media over 2 MB) to where you can get them, and changes to a skill go back
with `mm space sync --yes`. Not yet in a cloud session: Browse Hack, Midjourney, anything signed in on
your computer, media only in your library there.

**A skill's own code.** A skill carries its code in its own folder (`skills/<name>/engine/…`, scripts
beside it), so its space takes it everywhere. A project imports it by name, the same on every computer
and in the cloud: `import { Cat } from '@mediamake/skills/<name>/engine/Cat'` (the workspace's
`skills/<name>`, which links into the space). Its packages (react, remotion, `@mediamake/engine`) are the
studio's. `mm space add` and `mm space sync` name any code a skill uses that only this computer has (a
folder under `apps/studio/src` that isn't on GitHub, the workspace's `extensions/`): move it into the
skill.

### On Lambda

> Not used: the user doesn't want Lambda renders (2026-11-17). Render here or in a cloud session
> (Cloud sessions, below); this is kept only for someone who asks for Lambda by name.

`--lambda` renders the same thing on Remotion Lambda through mediamake, into the same files, and
prints what it cost. The render itself goes through mediamake's API (`/api/remotion/render` and
`/api/remotion/progress`), so it sits in your render history with its cost in the platform's cost
usage and the quota counted, like a render from the editor; the site and the key are the media
library's cloud login (`MEDIAMAKE_API_URL` / `MEDIAMAKE_API_KEY`, else `url` in
`~/.mediamake/config.json` and the Keychain; a local dev server needs no key). Deploying the
project's site and reading the composition's length use the AWS keys in `apps/mediamake/.env`
(`REMOTION_AWS_*`, with `config.mjs` for the bucket, regions and function presets); `--direct`
renders with those keys too, outside mediamake's books. Lambda renders are billed, so check the plan
first and start with a short window.

```bash
# the routing plan alone: what would go up, which way it leans and why (nothing is spent)
mm lambda plan <slug>

# a 20 s stretch (song seconds) → out/<slug>/clips/<slug>-<a>-<b>.mp4, with the cost and an estimate for the whole video
mm render <slug> --lambda --window=10-30

# the whole video (the previous render kept in v<N>/), at half size for a review, or a look
mm render <slug> --lambda
mm render <slug> --lambda --proxy
mm render <slug> --lambda --look=B --window=0-8

# a short, another region or function preset, or the site as it was last deployed (no bundle, no upload)
mm render <slug> --short=s01 --lambda
mm render <slug> --lambda --region=us-east-1 --preset=basic-fast
mm render <slug> --lambda --skip-deploy

# straight to AWS with the keys on this machine (no render record, cost usage or quota in mediamake)
mm render <slug> --lambda --direct

# follow a render mediamake already started (the id it printed, or from the render history) after a dropped connection
mm render <slug> --lambda --attach=<renderId>

# the pack: every file that would go up, with advice; --write keeps the advice as projects/<slug>/lambda.json
mm lambda pack <slug>
mm lambda pack <slug> --write

# deploy the site without rendering; what is deployed in the region
mm lambda deploy <slug>
mm lambda sites
mm lambda functions
```

The pack has rules, `projects/<slug>/lambda.json` (`lyrics_videos.lambda/v1`), applied to every
Lambda render and deploy and never to a local render: `"audio": { "codec": "aac", "bitrate": "256k" }`
encodes a lossless song for the cloud (a tenth of the size), `"videos": { "<input path>": { "height",
"crf" } }` re-encodes a clip bigger than the export to the export's height (never one with
transparency), `"skip": ["<input path>"]` keeps files the manifest lists but nothing uses out, and
`"preset"` fixes the function preset. Derivatives are made once into `out/<slug>/.lambda/derived/`
and swapped into the manifest and edits the render gets. Over 200 MB the pack renders with a warning,
over 500 MB the render refuses. `pack` suggests the song and bitrate encodes only past the 200 MB
line (or for a single file over 100 MB): a lighter pack does not make the render cheaper, its chunks
are render-bound; a clip taller than the export and a file nothing uses are flagged regardless.

The Lambda configuration (the function's memory, frames rendered at once, frames a chunk) is worked
out per render from how long the project's slowest frame takes (measured by its last Lambda render,
`.renders.jsonl` › `lambda.slowestChunkSecondsPerFrame`; the slowest seen so far assumed until then)
so that every chunk stays well inside Lambda's 15 min limit, and printed with its reason and
Remotion's price estimate before anything is spent (`plan` shows it for the whole video, a half-size
review and a 20 s window). `--preset=<key>` or `"preset"` in `lambda.json` takes one of mediamake's
`AWS_RENDER_CONFIGS` instead. The skill `render-cloud` is the judgement around all this: what to pack,
how a render is configured, when to spend.

How it works (`scripts/lambda.ts`): the project is bundled alone (`ONLY_PROJECT`) and uploaded as
its own site, `lyrics-<slug>` (`lyrics-<slug>-<region>` outside the default region), next to the
app's `mediamake` site. Its inputs travel as that site's public folder: exactly the files the
project needs are cloned (APFS, no space taken) into `out/<slug>/.lambda/public/<slug>/` (the
manifest, `video/edits.json`, the song, every file `assets` names, every file edits.json swaps in,
`fonts/`, `derived/`, any `'<slug>/…'` path written in the code), so on Lambda
`staticFile('<slug>/input/x.png')` finds the same file and the manifest goes in as inputProps
unchanged, swaps and all. `deploySite` compares the bucket by content, so a second deploy uploads
only what changed (the bundle after a code change, not the inputs). Scenes must load files through
`asset()` or the manifest; a `staticFile()` of a path outside `projects/<slug>/` has nothing to find
on the site. `--window`, `--region`, `--preset`, `--skip-deploy`, `--direct` and `--attach` are the Lambda path's own flags;
`--frames`, `--proxy`/`--scale`, `--look` and `--crf` apply as locally; other `remotion render`
flags don't.

The cost printed is Lambda compute as Remotion accounts it (S3 storage and transfer come on top);
the `.renders.jsonl` line keeps it (`lambda.costUsd`). Before anything is spent, the routing plan
(`apps/mediamake/docs/render-routing.md`) weighs the project's media against the heavy limits and
says which way it leans and why: the song plays all along, a clip the code names counts as playing
all along (overlays loop under everything), images are reported but not counted. A heavy project
still renders when asked (`--lambda` is the pick), with the reason shown; every Lambda chunk
downloads the clips it touches in full, so a video with long overlay clips costs more there than on
this machine.

## Review loop

The `revise-video` skill drives it; these scripts are its parts.

- **`preflight <slug>`** checks a render before the user sees it: black and frozen frames, a missing
  or short sound track, dropouts, clipping, a quiet master, and with `--source=<picture>` a render
  darker or duller than the user's picture. Findings become machine notes ("Preflight · …") that open
  the video's next revision in `<slug>.revisions/`; a rerun closes what is gone, and
  `--intended=<id> --why="…"` answers one that is meant. `--video=<mp4>` for any other render.
- **`wait-revision <slug>`** exits when the user sets a revision under `out/<slug>/` to "Ready for
  Claude" and prints its open notes. Claude runs it in the background after giving the review link.
- **`look-grid`** puts 2–4 look previews of the same stretch into one grid video, each tile labelled
  with its look ID, so the user picks by name in the Revisions screen. `wave-lab … --clip` makes one
  too.
- **`loop-stats [slug …]`** reads every `.revisions/` folder, the kept `v<N>/` versions and the render
  log: rounds and notes per video, and render minutes per production.

To render through mediamake's render API or Lambda, pass `inputProps = { manifest }`
with asset paths rewritten to public URLs.

## How a project is put together

Layers place scenes on the timeline. `at` is a manifest section label, `'all'`, or `{ from, to }` in seconds:

```tsx
export default defineProject({
  id: 'sample-pulse',
  fps: 30,
  width: 1920,
  height: 1080,
  layers: [
    layer({ scene: Backdrop, at: 'all' }),
    layer({ scene: KineticLyrics, at: 'verse-1', props: { accent: '#7cccff' } }),
  ],
});
```

Scenes are `React.FC<SceneProps<P>>` and get `manifest` and `section` as props. Kit hooks work in
absolute song time: `useSongTime`, `useSection`, `useLyrics`, `useBeat`, `useBar`, `useEnvelope`,
`useHit`, `useEnergy`, `asset`. Pure helpers in `src/kit/timing.ts` find lines by content
(`findLine`) and move on the grid (`beatAt`, `timeOfBar`, `cutBefore`, ...).

The composition loads `projects/<slug>/manifest.json` through `calculateMetadata`, and the duration
comes from the audio.

## Typokinetics (styles of lyric motion)

`src/typokinetics` is a shelf of lyric styles: each has a folder and a card, and a video picks one per section of
the song with a type score (`TypeScore`, or the storyboard's `type` step). `mm typo` lists them, shows a card,
checks the shelf and makes a sample. How to use them and how to add one: `src/typokinetics/README.md`.

## mediamake presets (vertical-float lyrics, waveforms)

`src/mediamake` runs mediamake's own editor presets inside a project: `VerticalFloatLyrics`
(the `sub-vertical-float` caption preset), `WaveformLayer` (spectrum fill/line with the Wave Look
looks, or the `waveform-audio` preset), `CoverBackdrop` and `TrackTitle`, plus the `lyricVideo()` and
`waveformVideo()` templates. A project can then be a few lines:

```tsx
import { lyricVideo } from '@mediamake/engine/lyrics';
export default lyricVideo({ id: 'my-song', cover: 'cover.jpg', lyrics: 'default', wave: 'default' });
```

See `src/mediamake/README.md`. After a preset changes in apps/mediamake, run
`mm sync-presets`.

Waveform lyric videos (a song and a picture in; the `make-waveform-lyric-video` skill) are a
`video/storyboard.ts` of three choices — wave, font set, caption animation — picked from
`catalog/` (see `catalog/README.md`) or designed for the song.
`mm wave-lab <slug> <waves|fonts|captions|final>` shoots the candidates on
the project's own song and picture; `-- catalog` shoots every catalog entry into `out/waveform-catalog/`.

## Remix projects (footage cut to a song)

A project with `video/edl.ts` is a music remix: existing footage cut to the song on its beat grid at
its own speed, joined by transitions (warp zooms anchored on the subject, match cuts, whips, spins,
subject cutouts carried over the next shot), with camera shake, wide-tracked lyric lines, punch
words behind the subject, motion graphics (`src/remix/gfx/`, three.js) and a few sound effects.
The engine is `src/remix/`; the footage's shots come from an analyze-video run in
`projects/<slug>/footage/`.

```bash
mm remix <slug>           # footage table, plates, anchors, resolve + check the cut list, shots.json
mm remix <slug> --matte   # + subject cutouts per footage shot (scripts/matte.py, BiRefNet via uv)
```

Configured by `projects/<slug>/video/remix.json` (`source`, `segregation`, `crop`, `window`). Driven by
the `make-video-music-remix` skill; `projects/hitixf1` is the reference.

### Shorts (vertical cuts of a remix)

`projects/<slug>/shorts/<id>/` is a vertical short of one stretch of the song: `short.json` (the
window, the formats), `edl.ts` (its cut list in the song's beats, usually starting from the long
edit's) and `index.tsx` (`defineShorts`, one composition per format: `<slug>-<id>-9x16`, `-3x4`,
`-4x5`). In a vertical frame `Remix` reframes each cut around its subject; `band()` and stacked
`split`s keep the wide picture sharp. Driven by the `make-video-music-remix-shorts` skill.

```bash
mm shorts <slug> pick                          # the three coolest stretches + alternates (mp3s, picks.png)
mm shorts <slug> make A,B,C --formats=9x16,3x4 # scaffold the approved ones
mm shorts <slug> mark C bad                    # never pick that stretch again
mm remix <slug> --short=s01                    # check the short's window
mm stills <slug> 0.2,5 --only --short=s01 --format=9x16
mm render <slug> --short=s01           # → out/<slug>/shorts/s01/<slug>-s01-<format>.mp4
```

## lyrics.json

Any of these, with times in seconds from the start of the song:

```jsonc
[{ "text": "City lights are humming low", "start": 3.0, "end": 5.4 }]           // lines; words spread evenly
[{ "text": "...", "absoluteStart": 0.48, "absoluteEnd": 26.08, "words": [...] }]  // mediamake caption format
{ "lines": [...] }  /  { "captions": [...] }                                     // either one, wrapped
```

When `project.json` has no `sections`, they're derived from the lyrics: gaps over 2.5s start a new
section, a repeated block becomes `chorus-n`, everything else is `verse-n`. Gaps over 6s become
`break-n`, and the parts before and after the lyrics become `intro` / `outro`.

See `projects/sample-pulse` for a complete example. Its song is a synthetic 120 bpm track.
