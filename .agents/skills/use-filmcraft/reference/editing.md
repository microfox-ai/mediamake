# Editing: projects, sequences, placing, trims, speed, nesting, keyframes

## The model

- A **project** (`.fcproj`) holds bins and items: media files, sequences, graphics, mattes. It stores
  each file's path, not the file. Move or delete a source and the project shows it offline.
- A **sequence** has its own frame size, fps and sample rate, and tracks: video `V1…` (V1 at the bottom,
  higher tracks draw over lower ones), audio `A1…`, and caption tracks `C1…`.
- A **clip** is a stretch of an item on a track. `sequence_inspect` gives each clip's `clip` id,
  `start` / `end` on the timeline and `sourceIn` / `sourceOut` in the file (ticks), `startFrame`,
  `endFrame`, `durationFrames`, `speed`, `reverse`, `gainDb`, its `link` (the clip's audio or video
  partner) and its `effects`. Every video clip starts with `motion`, `opacity` and `time_remap`. Every
  audio clip starts with `volume`, `channel_volume` and `panner`.
- Ids are numbers shared by everything in the project (items, sequences, clips, transitions,
  markers). They come back from each command, and repeat when the same steps run again from nothing.

## Starting

```text
file.newProject   {"name":"Teaser"}
file.newSequence  {"name":"Teaser 9x16","width":720,"height":1280,"fps":30,"video":3,"audio":3}
media_import      {"paths":["<abs path a.mp4>","<abs path b.mp4>","<abs path song.flac>"]}   → items
```

A plain `mcp` session or a `run` list without `--project` starts with nothing: without `newProject`
every command fails. `file.newSequence` gives the new sequence's id and makes it active. Pick the frame
of the delivery (720×1280 for a vertical review, 1080×1920 for a vertical master, 1280×720 or
1920×1080 for a wide one), because the clips are fitted to it.

## Placing

```text
timeline.place {"item":8,"track":"V1","seconds":0,"insert":false,
                "sourceIn":{"seconds":1.0},"duration":{"seconds":4},"audio":false}   → {"clips":[15]}
```

- `seconds` (or `time` in ticks, `frame`) is where it lands. `sourceIn` and `duration` choose the stretch.
  Without `duration` the whole rest of the file goes in.
- **Lengths are whole frames.** `duration:{seconds:3.75}` at 30 fps is 112.5 frames and was placed as
  112 (floored, with no warning), so four such shots made 448 frames instead of 450. Give
  `duration:{frame:113}` (placed exactly), and place the next shot at `frame:` the last one's `endFrame`.
- `insert:false` overwrites what is there. `insert:true` pushes everything later.
- `audio:false` leaves a camera clip's sound out (b-roll under music). `video:false` takes only the sound.
  With both, the audio goes to `audioTrack` (default A1) and the two are linked.
- `track:"new"` makes a track above the last.
- Back to back: place each at the previous clip's `end`, read from `sequence_inspect` rather than
  added up (a shot shorter than the length asked for ends early), or pass `items:[…]` to place several
  in a row.
- Fill or fit after placing (`clip.fillFrame` / `clip.fitToFrame`). A placed clip keeps 100 % scale
  whatever its size, so a 4K clip in a 720p sequence shows only its middle.

Found on 0.21.1: five placements with in points gave exactly 0–4, 4–8, 8–12, 12–16 and 16–19.5 s, and the
sourceIns asked for. `fillFrame` set 50 for 2160×3840 clips and 66.67 for 1440×2560 ones in a 720×1280
sequence.

## Changing the cut

| Move | Command | Notes |
|---|---|---|
| trim an edge, leaving a gap | `timeline.trim {clip, edge:"out", mode:"regular", deltaFrames:-15}` | negative shortens an out edge |
| trim and pull the rest along | same with `mode:"ripple"` | |
| roll a cut between two clips | `timeline.roll {left, right, deltaFrames}` | the total length stays |
| slip the content inside a clip | `timeline.slip {clip, deltaFrames}` | position and length stay |
| slide a clip between its neighbours | `timeline.slide {clip, deltaFrames}` | |
| cut in two | `timeline.razor {time, track}` or `{time, clip}` | |
| remove and close the gap | `timeline.delete {clips, ripple:true}` or `edit.rippleDelete {clips}` | |
| move to another time or track | `timeline.move {moves:[{clip, track:"V2", time}], insert:false}` | `copy:true` duplicates |
| speed | `clip.speedDuration {clips, speed:50, ripple:true}` | 50 = half speed, twice as long; `reverse:true`; `maintainPitch`; `interpolation:"opticalFlow"` for smooth slow motion |
| freeze a frame | `clip.frameHold {clips, time}` | |
| split a long take at its shot changes | `clip.sceneEditDetection {clips, applyCuts:true}` | `generateMarkers:true` only marks them |

Found: `clip.speedDuration {speed:50, ripple:true}` on a 6.5 s clip made it 13.07 s, and the sequence
grew by the same. It returns `null`.

## Nesting

A sequence is an item like a file: `timeline.place {item:<sequence id>, …}` puts the whole sequence in
another one as one clip. That is how a vertical cut becomes a wide version (`effects-color.md`
› Reframing), and how a finished section is reused. `clip.nest {name}` turns the selection into a new
sequence in place (select first with `timeline.select {clips}`).

## Keyframes

```text
effects.setParam {"clip":15,"effect":"motion","param":"scale","value":50,"time":0,"keyframe":true,"interp":"easeOut"}
effects.setParam {"clip":15,"effect":"motion","param":"scale","value":62,"time":1524096000000,"interp":"easeIn"}
```

- The first call with `keyframe:true` turns animation on and writes a key. Later calls at other `time`s add
  keys. The answer's `keyframes` count says how many there are (0 means a static value, which is still a
  success).
- `time` is timeline ticks. A key is kept where it was asked, even past the clip's end.
- `interp`: `linear`, `bezier`, `autoBezier`, `continuousBezier`, `hold`, `easeIn`, `easeOut`.
- `effects.addKeyframe` toggles a key (adds, or removes the one there). `effects.setInterpolation`
  changes an existing key.
- `motion` params: `position` ([x, y] in sequence pixels), `scale`, `scale_width`, `uniform_scale`,
  `rotation`, `anchor`. `opacity` params: `opacity`, `blend` (a blend mode by name or index).

Found: a push-in from scale 50 to 62 over 6 s, read back as 2 keyframes and seen in frames at 0.1 s and 6.4 s.

## Undo

Every edit is one undo step. `edit.undo` answers with what it undid (`{"undone":"Import Captions captions"}`),
and `edit.redo` brings it back. A `command_batch` that stops part way leaves the earlier steps applied:
read `failed` and `results`, and undo by hand when needed.

## Long sequences

`sequence.inspect {from, to}` (ticks or `{"seconds":n}`) lists only the clips, transitions and markers in
that stretch. Every track is still listed. Use it instead of reading the whole timeline when the cut is
long.
