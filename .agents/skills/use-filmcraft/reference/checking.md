# Checking a cut without watching it

Claude can't watch or listen. Every claim about a cut comes from a measurement or a frame you looked at.
Check in three places: the timeline (`sequence_inspect`), frames from the engine (`render_frame`), and
the export file (`scripts/check_render.mjs`).

## After each move

| Move | Check |
|---|---|
| shots placed | `sequence_inspect`: each clip's `start`, `end`, `sourceIn`, `durationFrames`, no gaps or overlaps on V1, the sequence's `durationFrames` |
| fill or fit | a frame of each shot: no 2× crop, no black bars (unless fit was asked for) |
| a transition | a frame in its middle shows both shots; the frames just outside it show one |
| a dip to black | half the dip is pure black, half is the fade: `check_render.mjs` lists the head and tail black apart (0.2 s or more); a frame in the fade's middle is half dark |
| a look | a frame of the brightest and the darkest shot: skin, shadows, highlights |
| a title, lower third, caption | a frame in its middle: spelling, inside the frame and the safe area, readable on the shot behind |
| speed or keyframes | frames at the start and the end of the change |
| music and ducking | the music clip's volume keyframes; the export's loudness and silences |
| captions | `captions.list` times against the voice; a burned frame; the sidecar's cues |
| a reopened project | `sequence_inspect` against the one saved before (clip count, transitions, markers) |

`render_frame {seconds, max_side:480}` returns the PNG inline. Save it from the client when it should be
kept (`build_cut.mjs` and a small MCP client do this), and look at it with the Read tool. Several frames
side by side in one picture (ffmpeg `hstack`) take one look instead of many.

## The export

```text
node scripts/check_render.mjs "<export>.mp4" --expect-seconds 19.5 --expect-size 720x1280 --expect-fps 30 \
     --lufs -14 --true-peak -1 --sheet sheet.jpg --frames 1,4,10 --out-dir frames
```

It prints the container, length, size, bitrate, the video and audio streams, loudness (integrated LUFS,
true peak, range), and any black, frozen or silent stretch, then PASS or FAIL for each expectation, and exits
1 on a failure. Built-in checks: no clipping (true peak under 0), sound for at least a tenth of the length,
no black stretch of 0.2 s or more inside the cut (black at the head and the tail is listed apart), no
frozen stretch over 1 s.

- **Length** within a frame and a half of what the timeline says, and the frame count the brief asked
  for (15 s at 30 fps is 450 frames: `build_cut.mjs` warns when the cut misses its `length`).
- **Size and fps** as the brief asked, not the source's.
- **Bitrate**: 3–8 Mbps for a 720p–1080p short. 20 Mbps means no bitrate was set.
- **Loudness** within 1 LU of the target, true peak at or under −1 dBTP for streaming.
- **A frozen stretch** is usually offline media (the red card) or a frame hold. **Silence for the whole
  length** is a missing music clip, a muted track, or offline audio. **A black stretch** inside the cut is
  a gap on V1.
- **The contact sheet** (one frame a second) shows the whole cut in one look: shot order, the look,
  titles and captions where they should be.
- Compare an export frame with `render_frame` at the same time when something looks off. They matched in
  every test, captions included.

## What to say

Give the user the export's absolute path, what changed, and the numbers ("19.5 s, 720×1280, 4.2 Mbps,
−14.1 LUFS, captions burned"). Never "it looks great" or "the music sits well": ask them to watch and
listen, and to say what to change.
