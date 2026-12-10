# Typokinetics

A public page at `/typokinetics`: browse the shelf of kinetic-typography styles (75 of them), play any
style live over your own song, set a style for each section of the song (the score), and take the result
away: as a link, as text for Claude, as a saved look, or as `video/type.json` in a project. The page
works signed out. A song, a picture or a transcript picked from the computer never leaves it; a saved look
carries only the "Tuned on" text its dialog showed (the project's folder or the file's name at first),
which the person can change or clear. Nothing is rendered here: the player is the only way anything is seen.

```
┌ ← Typokinetics   [ Search styles…  / ]  [Unit][Star][Suits][More][Script*][Mixes] 12 of 75 ┐
├───────────────────────┬──────────────────────────────────────┬───────────────────────────────┤
│ [Styles|My looks|Refs]│  player (the style drawn live)       │ Transcript                    │
│ Styles: cards, still  │  ▶ time · picture dark/light         │  ( Sample lines | A project | │
│   in view, one plays  │  part strip: sections named, one     │    A transcript file |        │
│   under the pointer   │   coloured band a style, scrub it    │    A Library song )           │
│ My looks: saved looks │ Score                                │  song · picture · sections    │
│   (Library, signed in)│  Default ▸ style                     │ Options                       │
│ References: the study │  Verse   ▸ style | as Default        │  the chosen style's settings  │
│   the styles came from│  Chorus  ▸ …                         │ Example references            │
│                       │  [Save to project] [Copy for Claude] │  ("Show all N" → References)  │
│                       │  [Save as a look] [Copy share link]  │                               │
└───────────────────────┴──────────────────────────────────────┴───────────────────────────────┘
 Filters show on the Styles tab only (off it they are hidden). *Script appears only when the picked
 song has a non-Latin script; More holds every other trait group. Panes resize (saved by the browser).

 375 px (under 900 px wide): one pane at a time, three tabs  [ Browse | Player | Details ]
 Browse = the left pane with its own Styles / My looks / References row; Details = the right pane.
```

"A Library song" shows only for a member the Cloud Library is open to (Cohort, for now; on the dev server, any signed-in
account). "Save as a look" and "My looks" need the same. Everything else works for anyone.

## Where everything comes from

- **The engine** (the styles' code). On the dev server it is the repo's own `apps/studio`
  (`NODE_ENV=development`). Everywhere else it is the site's static copy at `/engine/<id>/…`, listed by
  `/engine/index.json`; `lib/typokinetics/hosted-source.ts` reads it and cannot write. It is built by
  `node tools/typokinetics.mjs engine` at the repo root (the app's `dev` and `build` run it): every
  `.ts`, `.tsx` and `.json` under `src/` and `catalog/` (never a test, `node_modules`, a dot-folder or a
  dot-file) plus `engine.json`, copied to `public/engine/<id>/`, where `<id>` is a hash of the files, so
  the same engine keeps every browser's cache. It first builds the studio's generated files (its
  mediamake presets, which the kinetic style imports) and stops, naming the file, when one is still
  missing. Built, never committed. Only the public repo's own files go there, never a project or a workspace. On the dev
  server, `?engine=site` tries the site's copy instead. If the site has no index the page says so.
- **The shelf**, `typokinetics.json` at the repo root: every style's card, built by
  `node tools/typokinetics.mjs index` (the app's `dev`, `build`, `type-check` and `test` run it first).
  Built, never committed. `lib/typokinetics/shelf.ts` imports it; a card's `sample` field is left out.
- **The player** is the shelf's own preview project (`apps/studio/src/typokinetics/preview.tsx`),
  compiled in the browser by `lib/remotion-editor/compile.ts` (a style's code loads lazily, when first
  used). A style change sends the score and region as prop edits, with no recompile.
- **A project.** On the dev server, the workspace through `/api/dev-lyrics/*` (`projects`, `files`,
  `media`, `read`, `raw/...`; development only, 404 otherwise). Anywhere else, a folder the person opens
  with the File System Access API (Chrome or Edge; the page says so in one line). Read-only apart from
  `type.json` below. A project not prepared yet (`mm prepare <slug>`) says so.
- **A transcript file with its sound**: a Transcript Cleaner `<name>.transcript.json` and its audio,
  chosen as two files, dropped on the picker, or (dev server) a folder named in `?path=`. With no line
  marks, lines are cut at a pause of 0.5 s or after 8 words.
- **A Library song** (signed in, Library open to the account): the transcript is read once; the sound
  and picture arrive as signed links that last an hour, are asked for again after that, go to the page
  and nowhere else, and are never kept in the link, the saved state or the dev probes. Over 5,000,000
  characters of transcript text is not played.
- **`lib/typokinetics/references.json`** (committed; 534 records, about 60 kB, no clips): per reference
  its `id`, `group`, `unit` and `lead` when they are the shelf's own words, `tags` that are the shelf's
  own tags or trait words, and a `pin` only when a `<clip>.source.json` names the clip's own https page.
  The notes' text and the contact sheets are never in the repo: the page reads them, in memory, from the
  person's own study folder when they open it (`notes/all.json`, `sheets/<group>/<id>.jpg`). Rebuild with
  `node tools/typokinetics.mjs references --from=<study folder> [--sources=<folder>]`; the build stops on a
  key, quote, `@` or capital letter it may not write. **Rebuild it when the shelf's tags or trait words
  change**: a tag outside the shelf's words is dropped, and a style's examples are its card's
  `references.pins`.
- **Saved looks**: entries of the `lyric-looks` Cloud Library collection ("Lyric looks"), each with a
  `look` file shaped like `type.json`, plus name, styles, sections, suits, notes and made-on fields.

## The one file the page writes

`projects/<slug>/video/type.json` (`mediamake.type-score/v1`, `lib/typokinetics/type-file.ts`): the
tidy score (only what differs from each card's defaults), the region and picture mode when the person
changed them, `savedAt`, `from: "lyric-maker"` and the `engine` version. A save keeps the score it
replaces in `earlier`, newest first, **ten at most**, and writes nothing when nothing changed.

Guards on the write path:
- The path must match `TYPE_PATH`: one plain project folder name (no slash, backslash, `%`, leading dot)
  and `video/type.json`. The folder source, the dev server's route and the file's own checks use that one
  pattern. This page writes nothing else in a project. (The shared dev route also writes the editor's `video/edits.json` and new files under `input/swaps/`: those are another page's.)
- The project's `video` folder must exist already; nothing is made.
- Before a save the file is read again. If it changed since the page last read or wrote it (Claude or
  another tab), or it is not a score this page can read, the page asks before keeping it as an earlier one.
- Dev server: `PUT /api/dev-lyrics/raw/...` refuses a path through a symlink, a body over 256 kB, and
  anything that does not parse as a type score; it writes only the score as read, through a temp file and
  a rename. The folder source asks for write access with the click.

To the Cloud Library, only on a person's press and after the Library's own question: "Save as a look".
It sends the name, what it suits, the notes and the "Tuned on" text exactly as the dialog shows them (an
empty field is not sent), the styles and sections, and the look's file.
A share link needs no account; a score is carried in it (below).

## The link's parameters

The page rewrites its own keys as you work (`history.replaceState`) and leaves any other key alone.

| Key | What it does |
| --- | --- |
| `q`, `unit`, `star`, `suits`, `script`, `mix=1`, `t.<group>=a,b` | the Styles filters (`star` is the lead filter) |
| `style=<id>` | the Default row's style (written by the page) |
| `project=<slug>` | a project to open once the workspace is known (on the site, after the person opens theirs) |
| `at=<seconds>` | where the playhead starts in a project or file |
| `s=<packed score>` | a shared score (base64url JSON); wins over `look` and `style`; no account needed. Over 4,000 characters it is refused: "Copy share link" says to save a look instead |
| `look=<space>/<entry>` | a saved look, read once (needs the Library) |
| `path=<folder>&song=<name>` | a transcript folder and the song in it. **Dev server only** (`openDevFolder`) |
| `engine=site` | the site's engine copy. **Dev server only** |
| `refs=<folder>` | the study folder, by path. **Dev server only** |

A bad `s` or `look` is reported and the next source is tried. Scores from a link are checked (safe style
ids, section names and option values; at most 60 keys).

## Dev probes

On the dev server only, `window.__typokinetics` holds:
- `store`: the page's own state store (get or set it). It holds what the page plays, so it can hold a
  Library song's links: do not print it.
- `live()`: `{ stills, players }` alive now.
- `player()`: `{ frame, playing, durationInFrames, style, compiled }`. The player sets the first four (the
  frame on screen, whether it plays, its length in frames, and the style drawn at that frame); before it
  is on screen they read `0`, `false`, `0` and `null`. `compiled` is the store's count of how many times
  the big preview compiled (`store.ts`), so it is always there.
- `typeFile()`: `{ slug, text, file }` as last read or written for the picked project, or `null`.
- `looks()`: who can save, the tab, what was listed (name, ref, space, styles), what is applied, and the
  last problems.
- `references()`: `{ status, loaded, forStyle, shown, folder, notes, sheets, sheetsAlive }` (the folder's
  name and a count of notes, never their text).
- `librarySong()`: the dialog's state: what was listed (titles only), what is picked, its problems.
None of the functions returns a signed link or note text.

## Limits and counts

- Cards: at most **8 stills** and **1 player** alive at once (`live-cards.ts`). The player is the card
  under the pointer on a wide page, else the card nearest the middle. A card whose sample can't be read
  rests until it leaves the view, and tries 3 times at most.
- References list **48** at a time ("Show more"); "Show all N" on a style lands on exactly its N.
- Library reads (every one is counted, and there are none on page load or on the Styles tab):
  - My looks: one list when the tab is first opened, again on Refresh and after a save (up to 200);
    using a look, or opening `?look=`, is one read; a save is the Library's own question first.
  - A Library song: opening the dialog reads the spaces once and lists each song collection once; a search
    waits for a 300 ms pause and at least 2 letters (or none: an empty box lists everything), and one asked before in the same opening is not asked again;
    a pick is one read and one call for the links.
- A share link carries up to 4,000 characters of score.

## Tests and checks

From `apps/mediamake` (quote the globs):
- `npx --yes tsx@4 --test "lib/typokinetics/*.test.ts" "lib/remotion-editor/*.test.ts"`: the page's logic
  (search, score, link, looks, transcript, type file, pick, playhead, references, the hosted source) and the
  in-browser compiler.
- `npx --yes tsx@4 --test "components/typokinetics/*.test.ts" "lib/remotion-editor/server/*.test.ts" lib/cloud-library/library.test.ts`:
  the looks and Library-song stores (with a fake Library), the dev write route's guards, the Library.
- `npx eslint components/typokinetics lib/typokinetics`.

From the repo root: `npm run type-check -w mediamake`, `npm run test:engine -w studio` (the engine and the
shelf's styles), `npm run mm -- type-check --studio`, `npm run mm -- typo check` (every card's fields).

## Not in this round

- No rendering from the page, and no sample videos: a card draws and plays its style live.
- No pin links for references (the study has none) and no clips play.
- The catalog entry (`app/typokinetics`) is held until the page was used on a real video.
- Saved looks and Library songs are for Cohort members for now (on the dev server, any signed-in account).

## Code

- `app/(public)/typokinetics/page.tsx`: the route; it renders `TypokineticsWorkspace`.
- `components/typokinetics/store.ts`: the page's state (engine, song, score, filters, link) and the
  `window.__typokinetics` probes. `live-cards.ts` (which cards draw, and each style's sample lines),
  `type-save.ts` (Copy for Claude, Save to project), `looks-store.ts` and `use-looks.ts` (saved looks),
  `library-song-store.ts` and `use-library-song.ts` (the Library song dialog), `references-store.ts`
  (the study folder and the list).
- Panes: `TypokineticsWorkspace.tsx` (header, layout, phone tabs), `Filters.tsx`, `StylesPanel.tsx`,
  `StyleCard.tsx`, `LooksPanel.tsx`, `ReferencesPanel.tsx`, `PlayerPanel.tsx`, `PartStrip.tsx`,
  `ScoreRows.tsx`, `SidePanel.tsx`, `TranscriptPicker.tsx`, `OptionControls.tsx`, `LibrarySongDialog.tsx`,
  `SaveLookDialog.tsx`, `CopyByHand.tsx`.
- `lib/typokinetics/`: `shelf.ts`, `search.ts`, `score.ts`, `link.ts`, `looks.ts` (looks and the share
  link), `type-file.ts`, `transcript.ts`, `pick.ts`, `playhead.ts`, `preview.ts`, `hosted-source.ts`,
  `references.ts` and `references.json`, `sample-cache.ts`, `card-frames.ts`, `disk-watch.ts`,
  `media-error.ts`, `types.ts`.
- Shared: `lib/remotion-editor/` (compiler, folder source, `server/lyrics-fs.ts`),
  `app/api/dev-lyrics/*` (dev routes), `tools/typokinetics.mjs` at the repo root (`index`, `engine`,
  `references`).
