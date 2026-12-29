---
name: use-filmcraft
description: Edit video in FilmCraft, the open-source non-linear editor (a Premiere-style timeline with Lumetri colour, Essential Sound, Essential Graphics, captions and multicam), through its MCP server or its command line (filmcraft-cli), with no window needed. Use it to cut a rough cut or a short from clips (in and out points, back to back, trims, ripple, speed, nesting), add transitions and dips to black, put a colour look on (Lumetri presets, LUTs, curves), add titles, lower thirds and end credits from templates, add captions (typed, imported from SRT or VTT, burned in or as a sidecar), lay a music bed with fades and gain that ducks under a voice, add markers, make a 16:9 version of a 9:16 cut or the other way round (blurred fill, fit or fill), export H.264, HEVC, ProRes or DNxHR, a GIF, stills, PNG sequences or the audio alone at a size, bitrate and loudness, hand the project over as EDL, FCP XML, FCPXML or OTIO, and give the .fcproj to the user to finish by hand in the FilmCraft app, then bring their changes back. Every export is checked by measuring it (size, rate, length, bitrate, loudness, black or frozen stretches) and by looking at its frames, since Claude can't watch it. Use when the user says "cut these clips together", "make a rough cut", "edit this in FilmCraft", "put these shots on a timeline", "add a cross dissolve / fade to black", "grade it warm / give it a film look", "add a title / lower third / credits", "caption it", "burn in the subtitles", "add music under it and duck it under the voice", "make a vertical / 9:16 / 16:9 version", "export it at 720p / for Shorts / as ProRes / as a GIF", "give me an EDL / XML / OTIO for Premiere / Resolve", "open it in FilmCraft", "let me finish it myself", "/use-filmcraft", or when another skill needs an editable timeline project instead of a flat ffmpeg or Remotion render. Not for videos made in code (Remotion and the make-* video skills: make-lyrics-video, make-video-music-remix and the rest, revised with revise-video), motion graphics and compositing (use-effectcraft), mixing or mastering audio (use-soundcraft), breaking down an existing edit (analyze-video), or downloading footage (use-yt-dlp).
metadata:
  version: 0.1.0
---

# use-filmcraft

FilmCraft (github.com/storytold/filmcraft, MIT or Apache-2.0, by Storyteller / ArtCraft) is a
non-linear video editor in Rust. Projects hold bins, media items and sequences. Sequences hold video,
audio and caption tracks with clips, transitions, effects, keyframes and markers. On top of that come
Lumetri colour, Essential Sound (ducking, loudness, repair), Essential Graphics (text, shapes,
templates), captions, transcripts, multicam and an export engine with presets. Projects are `.fcproj`
files that point at their media where it lies, and copy none of it. Its command line,
`filmcraft-cli`, runs every one of its 748 commands with no window, and serves them over MCP. The
FilmCraft app opens the same projects for editing by hand. All of it is local: no account, no key.

Everything this skill and its folder say was run on filmcraft-cli **0.21.1** and measured. The folder:

| | What | Read it when |
|---|---|---|
| `reference/command-index.md` | "I want to …" → the command, for every common task | finding a command |
| `reference/editing.md` | projects, sequences, placing, trims, ripple, speed, nesting, keyframes, undo | building or changing a cut |
| `reference/effects-color.md` | effects and their parameters, Lumetri looks and LUTs, transitions, reframing 9:16 ↔ 16:9 | the look, a transition, a reframe |
| `reference/audio.md` | gain, fades, Essential Sound types, ducking, loudness, audio effects, voice and transcripts | music, voice, levels |
| `reference/titles-captions.md` | text layers, graphics templates, caption tracks, SRT/VTT in and out, burning in | titles, lower thirds, subtitles |
| `reference/export-files.md` | export settings and presets, sizes and bitrates, stills, audio only, jobs, interchange, offline media, project files | getting anything out |
| `reference/checking.md` | how to check a cut without watching it: what to measure for each move, frames, sheets | before the first export |
| `recipes/` + `README.md` | specs and step lists to copy: a rough cut with music, a 16:9 teaser from vertical shots, a captioned short, a 16:9 version of a vertical sequence | starting a job of that kind |
| `scripts/build_cut.mjs` | a JSON cut spec → a whole project and its export, through the MCP server: frame-exact lengths, framing of each shot, title fades, drafts | building a cut from clips |
| `scripts/check_render.mjs` | streams, size, rate, length, bitrate, loudness, black, frozen and silent stretches, a contact sheet, frames | checking any export |
| `LICENSE-MIT` | FilmCraft's licence: parts of this skill come from its agent guide | sharing or changing the skill |

**Where this comes from.** FilmCraft's own agent guide (`docs/agents.md` and `docs/control-protocol.md`
in its repo) gives the MCP server's tools and conventions, the tick time base, the bridge and the
control channel, the CLI's subcommands and the install paths. Everything else here was added by
running it: the loop, the rules in section 4, the MediaMake fit, the references' "found" notes, the
recipes and both scripts. Where the guide (written for a newer build) and 0.21.1 differ, this skill
follows 0.21.1 and says so.

## 1. First: check the MCPs

| MCP | Need | Used for | Without it |
|---|---|---|---|
| `mcp/filmcraft` | required | Building, changing, checking and exporting projects (`filmcraft-cli` alone does the same with `exec`, `run` and `export`) | Nothing to edit with: install it first |

- The MCP's tools: `mcp__filmcraft__command_run`, `command_batch`, `command_list`, `doc_inspect`,
  `project_inspect`, `sequence_inspect`, `media_import`, `render_frame`, `render_preview`, and for an
  app reached through the bridge also `ui_inspect`, `ui_elements`, `ui_click`, `ui_drag`, `ui_key`,
  `ui_type`, `ui_screenshot`, `ui_control`. A connector added in the Claude app has another prefix: match
  the names, and load deferred ones with ToolSearch.
- Or the command line: `filmcraft-cli --version`. It is not on the PATH after an install. Windows (MSI,
  per user): `%LOCALAPPDATA%\Programs\ArtCraft\FilmCraft\filmcraft-cli.exe`. Linux deb/rpm:
  `/usr/bin/filmcraft-cli`. macOS: the release's `filmcraft-cli-<version>-macos-universal.zip`, or inside
  `FilmCraft.app/Contents/MacOS/`.
- The app, for editing by hand: `filmcraft.exe` beside the CLI on Windows, FilmCraft.app on a Mac.
- The checks need `ffmpeg` and `ffprobe` (`mm doctor` looks for them) and Node.

Missing: with the user's yes for the download, install it from MediaMake (`mm items install
mcp/filmcraft --yes` on a computer signed in to MediaMake, else the prompt "Set up mcp/filmcraft from
MediaMake by following https://github.com/microfox-ai/mediamake/blob/main/install.md"). It names the
release file for this computer (check it against the release's `SHA256SUMS.txt`) and adds the server
to Claude Code. By hand it is the same:
`claude mcp add --scope user filmcraft -- "<full path to filmcraft-cli>" mcp`, with a full path, since
the Claude app may not have the install folder on its PATH. The tools come in the next session. The
command line alone does everything here, so a session without the MCP still works.

## 2. Ways to drive it

| | How | Best for |
|---|---|---|
| MCP, headless | `filmcraft-cli mcp` (a new, empty session), `mcp --project <p>.fcproj` (opens one), `mcp --demo`. `command_run {id, params}`, `command_batch {steps:[{id, params}], stop_on_error}`, `media_import {paths}`, `sequence_inspect`, `render_frame {seconds, max_side}`. One session stays open between calls, so ids come back and feed the next call | building and changing a cut step by step while looking at frames |
| `scripts/build_cut.mjs` | a JSON spec (shots with in points, lengths and framing, fill or fit, transitions, a look, a title with fades or a lower third, music, voice, ducking, captions, markers, the export) → `node build_cut.mjs cut.json [--draft]`. It drives the MCP server itself and writes the project, its export and every call it made, and warns where the cut differs from the spec | a whole cut from clips in one go; recipes |
| CLI | `filmcraft-cli [--project p.fcproj] [--save \| --save-as new.fcproj] exec <id> '<json>'`; `run steps.jsonl` (one `{"id","params"}` a line, `#` comments); `export <out> [--preset] [--start --end] [--settings json]`; `render --seconds S --out f.png`; `inspect sequence`; `commands <word>`; `describe <id>` | exports, stills, one-off changes, repeatable step lists |
| The open app (bridge) | the app started as `filmcraft --control <port> <p>.fcproj` and a second server `filmcraft-cli mcp --bridge 127.0.0.1:<port>`, both with the same `FILMCRAFT_CONTROL_TOKEN` (64 hex characters) in their environment. The `ui_*` tools work only here | screenshots of the window, changing what the user is looking at |

What differs from one to the next, and bites:

- **0.21.1 has no `--headless` flag** (FilmCraft's newer docs use one: here it is "unknown mcp option").
  Plain `mcp` is already headless, and there is no mode that finds an open window by itself. Reaching the
  app always takes `--control` and `--bridge`.
- A new headless session has **no project**: `file.newProject {name}` first, then
  `file.newSequence {name, width, height, fps, video, audio}`. With `--project` it opens on the
  project's active sequence.
- A `run` list starts from nothing every time (or from `--project`), and cannot use an earlier line's
  result. Ids repeat from run to run, though: run once, read the ids (`inspect`), write them into the
  next lines. `run` prints one JSON line per step and waits for each export.
- `--project p --save` writes back to `p`. Save to a new name instead (`--save-as`, `file.saveAs
  {path}`): earlier versions stay.
- Find a command with `filmcraft-cli commands <word>` or MCP `command_list {filter}`, and its parameters
  with `describe <id>`. The catalog marks a command "(off)" until a sequence or a selection exists.
  Commands that take named targets (`clips: [...]`, `item`) work without any selection.
- Time is in ticks, **254 016 000 000 a second**. Most commands also take `{"seconds": n}`, `{"frame": n}`
  or `{"timecode": "…"}`, and some take a `seconds` field directly (`timeline.place`, `captions.add`).
  Tracks are `"V1"`, `"A2"`, `"C1"` or `"new"`, but `graphics.newText` and `graphics.template.apply` take
  `track` as a 0-based video track index (1 is V2).
- Errors are plain: a failing command is an error with the engine's reason ("no track V9 in this
  sequence (`track`)"), and a misspelt tool argument is a JSON-RPC −32602 that lists the right names.
  Several commands return `null` on success (`graphics.set`, `captions.setStyle`, `clip.speedDuration`).
- There is no sound and no playback headless. The user watches an export, or the app.
- `filmcraft-cli` writes its status line ("exported … in 7.5s", "rendered …") to stderr. Windows
  PowerShell 5.1 shows that as a red `NativeCommandError` even though the exit code is 0: go by the exit
  code and the JSON on stdout, or run the CLI from another shell.

## 3. The loop: brief → start → build → check → show → hand over → bring back

1. **Brief**: what the footage is and where it is, what the cut is for (a Short, a reel, a YouTube
   video, a teaser), the frame (9:16 or 16:9, the size, the fps), the length, the music and any voice, the
   words on screen, the look, and the delivery (format, bitrate or quality, loudness, captions burned or
   beside it). Say what a loose word was taken to mean ("warm" as which look, "short" as how many
   seconds) so the user can correct it. Read the user's notes (`mm notes use-filmcraft`) and any skill
   that owns the job: its preferences win over this one's defaults.
2. **Start** in the workspace (`mm workspace` says where it is): register the job
   (`mm media production new <slug> --skill=use-filmcraft`), keep the project in `projects/<slug>/`, and
   put exports in `out/<slug>/`. Search the media library before anything else (`mm media find <words>
   --kind=footage`, `--sheet` to look at what it found; its tags name subjects, not moods, so search by
   what is in the shot). Bring library clips into the project with `mm media use <id> <slug>`, so the
   project keeps working when the library moves files. The user's own songs and footage outside the
   library stay where they are, and are only read.
   **Music** comes from, in this order: the library (`mm media find <words> --kind=music`, `--channel=<id>`
   for a channel's songs; the kinds are footage, overlays, images, art, music, sfx, references, fonts
   and 3d), the user's own songs in their channel folders, or the user: ask for a song of theirs, or offer
   to make one, locally (use-yue2-music, use-comfy) or paid (ElevenLabs music, its price shown first and
   made only after their yes). A stand-in (a generated pad, a tone) is only ever used and shown labelled
   as a placeholder, never as the bed.
3. **Build** in this order: the sequence at the delivery frame, the shots on V1 with their in points and
   lengths, fill or fit and the framing of each shot (section 4), trims and speed, transitions, the look,
   titles and graphics on V2 and
   up, then music, voice and ducking, captions, and markers last. Use `build_cut.mjs` for the whole first
   pass, and MCP calls for the changes after it. One change at a time when the user is steering.
4. **Check** before the user hears of it (`reference/checking.md`): `sequence_inspect` for placement and
   lengths, `render_frame` at each cut, title and caption, then the export through
   `check_render.mjs` (size, fps, length, bitrate, loudness, true peak, black or frozen stretches) and a
   look at its contact sheet. Fix and export again.
5. **Show**: a review export is 720p or less at CRF 26: the whole piece when it is short or the user
   asks to see all of it, else a range around what changed (`--start`/`--end`, or `range:"custom"`). The
   master is made once, after they sign off, to their spec (or the platform's preset). Give the absolute path of each file. Say what changed
   and what was measured, never how it looks or sounds, and ask the user to watch.
6. **Hand over** when the user wants to finish by hand (section 5), and **bring back** what they changed.
7. **Deliver** only what the user approved, as they asked (`mm media deliver <slug> …`).

**Rounds.** Passes before the first showing are drafts: they go over one draft (`build_cut.mjs --draft`
writes into `drafts/` beside the spec, over the last draft). Every round the user has seen is a new file
(`<name>-2.fcproj`, `<name> v2.mp4`), and earlier ones stay: `build_cut.mjs` refuses to write over one.

## 4. The rules that cost the most time (all proved on 0.21.1)

- **Placed clips are not scaled to the frame.** A clip larger than the sequence comes in at 100 %, so a
  4K vertical clip in a 720×1280 sequence shows a 2× centre crop. Run `clip.fillFrame {clips}` (cover,
  crops the overflow) or `clip.fitToFrame {clips}` (whole picture, bars) after placing, and look at a frame.
- **A 9:16 shot in a 16:9 cut keeps only a centred band** (about a third of its height), which cuts off
  hands and faces. Move the crop: the picture's shown height is the source height × scale / 100, and to
  keep the source's fraction *f* (0 top, 1 bottom) in the middle, set `motion` `position` y to
  H/2 + (0.5 − *f*) × shown height, clamped so no edge shows. The same with x for a wide shot in a tall
  frame. `build_cut.mjs` does it from `focusY` / `focusX` on a shot (`effects-color.md` › Vertical shots).
- **Lengths are whole frames.** `timeline.place` floors `duration:{seconds}` to a frame (3.75 s at 30 fps
  became 112 frames, so four shots made 448 frames, not 450). Give `duration:{frame:n}`. `build_cut.mjs`
  snaps seconds to the nearest frame, takes `frames`, and warns when the cut misses a requested `length`.
- **A Dip to Black on one edge is half black, half fade.** 30 frames at the head gave 15 frames of black
  then a 15-frame fade, and 40 at the tail a 20-frame fade then 20 of black. Ask for twice the fade you
  want.
- **The default H.264 bitrate is very high**: about 20 Mbps for a 720×1280 short (49 MB for 20 s). Set
  `bitrateMode:"crf"` with a `crf` (26 for reviews), a bitrate, or a preset. What a CRF gives depends on
  the footage: 1.7–4.7 Mbps at 23 and 3.4–5.5 Mbps at 26 were measured at 720p (water, foliage and
  burned captions cost the most). NVENC declines CRF and falls
  back to software with a warning: for the GPU encoder use `hardwareEncoding:"auto"` with
  `bitrateMode:"vbr1Pass"` and a `bitrateKbps`.
- **Loudness is set at export**: `loudnessLufs:-14` gave −14.1 LUFS with true peak −1.8 dBTP. From the
  CLI it is `--settings '{"effects":{"loudness":{"enabled":true,"target_lufs":-14,"true_peak_dbtp":-1.5}}}'`
  (a −1 ceiling measured −0.9 after AAC, so ask for 0.5 dB under a limit that must hold). Without it the
  export is as loud as the mix happens to be. With it, clip gain on a music-only cut changes nothing
  (−6 dB and 0 dB both came out at −16 LUFS): gain matters between tracks, the bed under a voice. "Quiet"
  can mean a lower export target, or the music lower under the voice: ask, or state the target taken.
- **"Warm" is Golden Dusk** unless asked otherwise: it warms, adds saturation and keeps the black and
  white points. Warm Negative lifts the blacks and adds less colour (on an already colourful shot it took
  some away), a faded film look: use it for "film", "faded", "vintage", or shots already full of colour.
- **`--scale` does not shrink a preset with a fixed frame size.** "Social Vertical 1080×1920" with
  `--scale 0.6667` still wrote 1080×1920. Override the size in the settings instead
  (`--settings '{"frameSize":[720,1280],"bitrateKbps":6000,"maxBitrateKbps":8000}'`). `width`/`height`
  on `file.exportMedia` with a preset changes the size but keeps the preset's bitrate. With no preset, or a
  preset without a fixed size, `--scale` does shrink the export.
- **Frames and screenshots come back inline.** The MCP `render_frame`, `render_preview` and
  `ui_screenshot` take no path. Keep `max_side` small (480–640 for a frame), and save the PNG from the
  client. For a file on disk use the CLI: `render --seconds S --out f.png --scale 0.5`, or
  `file.exportFrame {path, format, time}`.
- **Offline media renders as a "MEDIA NOT FOUND" card**, and the CLI's export then exits 1 (0 with
  `--allow-offline`). The MCP export lists it in `offlineMedia`. `media.findMissing` lists what is
  gone. `media.relink {item, path}` refuses a file with another name unless given `force:true`.
- **Essential Sound keys are dotted camelCase** (`ducking.reduceDb`, `volume.levelDb`). `ducking.on` does
  not exist: ducking is on by default for a Music clip against Dialogue clips. Set the types
  (`essentialSound.setType`), then `essentialSound.generateDucking {clips:[music]}` writes the volume
  keyframes. Run it again after the voice moves.
- **Effect parameters go by the effect's place on the clip.** `effects.apply {clips, effect:"Gaussian
  Blur"}` answers with its `index`. `effects.setParam {clip, effect:<index or "motion">, param, value}`
  sets it, and adds a keyframe with `keyframe:true` and a `time` (later keys at other times animate it).
  A keyframe count of 0 in the answer is a successful static edit.
- **Interchange loses things, and says which**: read the `report` of `file.exportInterchange`. EDL keeps
  V1 only, with relative paths. Graphics become offline media in XML, FCPXML and OTIO. Grades mostly don't
  survive. Hand over the `.fcproj` when the other side is FilmCraft.
- **Graphics templates are built on a 1920×1080 canvas.** In a vertical or smaller frame a lower third
  comes out small: raise its size control (`Name Size`, `Title Size`) or scale the clip. The GIF preset
  is 640×360, so a vertical cut is letterboxed in it.
- **Long exports are jobs.** `file.exportMedia` with `wait:true` (or the CLI's `export` and `run`) waits.
  Without it, it answers `{job, poll:"jobs.list"}`, and `jobs.list` gives progress, ETA and the result.
- **`filmcraft.exe --help` opens a window** on Windows and stays running. Ask `filmcraft-cli` for help,
  and close only a process you started.

## 5. Hand it to the user, and bring the cut back

1. Save the project under a new name in the job's folder (`file.saveAs`), and say which sequence is
   the one (`file.newSequence` names it), where the music, voice and graphics tracks are, and what the
   markers mark.
2. Open it for them: `filmcraft "<project>.fcproj"` (on Windows the full path of `filmcraft.exe`, beside
   the CLI). To look at or drive the window as well, start it with `--control <port>` and a fresh
   `FILMCRAFT_CONTROL_TOKEN` (64 random hex characters, only in the environment of the app and of the
   CLI, never in a file or a message), then `filmcraft-cli mcp --bridge 127.0.0.1:<port>`, `ui_screenshot`,
   and `ui_control {method:"app.quit"}` only for an app you started.
3. While the app has the project open, change it only through the bridge, never by writing the file
   under it. The user saves in the app.
4. Back: `filmcraft-cli --project <p>.fcproj inspect sequence` (or `mcp --project`) reads what they
   changed. Export and check as in the loop. Never build over a project the user may have changed: a new
   build is a new file.

## Where it runs

| Step | Needs | A person's yes | Safe to repeat | Without it |
|---|---|---|---|---|
| 1. Check it is there | nothing | no | yes | - |
| 2. Brief and start | media:library | no | yes | work from the files the user names |
| 3. Build | mcp:filmcraft | no | yes | a to-do for a place with FilmCraft |
| 4. Check | mcp:filmcraft, render | no | yes | a to-do for a place with FilmCraft |
| 5. Show | nothing | no | yes | - |
| 6. Hand it to the user | mcp:filmcraft, app:filmcraft | no | yes | a to-do: open the project in FilmCraft on the user's computer |
| 7. Bring the cut back | mcp:filmcraft | no | yes | a to-do for a place with FilmCraft |
| 8. Deliver | media:library | yes | no | give the paths of the approved files |

`mcp:filmcraft` is the MCP or `filmcraft-cli` alone. Installing it downloads a release, so ask first.
The checks use ffmpeg and Node. Exports run on the computer, and nothing here costs money. FilmCraft's
transcripts and voices download a model the first time (`transcript.models`, `tts.voices` say the size):
ask before that too.

## Feedback log

This log is shared and changes only when the skill is updated, never in a session. New lessons go in
your notes, outside the skill. Read them with this log before planning:

```bash
mm notes add use-filmcraft "<what the user said> → <the rule>"   # a new lesson, dated for you
mm notes use-filmcraft                                           # your notes for this skill
```

- 2026-12-30 · first tried (tests, not productions) on filmcraft-cli 0.21.1 for Windows, with library
  footage, a music bed and a voice line. Run over MCP in one session each: a 9:16 rough cut from five
  clips (in points, fill, dissolves, dips, a look, a title, music with fades and ducking, markers), a
  reopened project with captions, interchange and an async export at a set loudness, a 16:9 version with
  a blurred fill, batches, keyframes, speed, a lower-third template, SRT import and undo. Over the CLI:
  presets, ranges, stills, audio only, a GIF, a PNG sequence, ProRes, the queue, NVENC and offline media.
  Also the open app through the bridge, and both scripts. What they showed is sections 2 to 5 and
  `reference/`. One wrong key failed (`ducking.on`); no command crashed or hung. Not tried: transcripts and
  voices (model downloads), multicam, masks and tracking, the Mac and Linux builds.
- 2026-12-30 · a fresh session following only this skill cut a 15 s 16:9 teaser from four 9:16 library
  clips; what it had to guess is now written in: framing vertical shots in a wide frame (`focusY`/`focusX`),
  lengths snapped to whole frames and a warning on the total, a dip being half black, where music comes
  from and that a placeholder is labelled, loudness versus clip gain and what "quiet" means, one review
  quality (720p, CRF 26), the title's `at` and fades, `projectName`, "warm" as Golden Dusk, PowerShell's
  red stderr, drafts before the first showing (`--draft`), and head and tail black reported apart.
