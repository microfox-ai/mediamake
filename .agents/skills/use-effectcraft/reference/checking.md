# Checking without watching

Claude can't watch a render. Every output is measured and its frames looked at before the user
hears of it; "Done" from the render queue only says the app finished writing.

## 0. Footage for a test or a preview

Never put a name or a title over an identifiable real person who isn't that person, in a preview
either. Use a clip with no people in it, the user's own footage, or a plain or blurred background;
a real person's name goes only over that person, in footage given for it. To find a wide clip in
the media library: `mm media find <words> --kind=footage --json` (`--all` for everything), keep
those whose `width` is more than their `height` (there is no orientation flag), then look at a few
frames of the one you pick (its `thumb`, or `ffmpeg -i <clip> -vf fps=1/5,scale=160:-2,tile=6x1
-frames:v 1 t.jpg`). A tall clip fills a wide frame with `layer.transform {op: "fitWidth"}`.
`recipes/preview-over-footage.jsonl` nests the overlay over the clip.

## 1. While building: look at frames (Looking while building)

Over MCP:

- `render_preview {times: [0, 0.3, 0.6, 1, 2.5], columns: 5, max_side: 320}`: one contact
  sheet, labelled with the times. Pick the moments that matter: the start of each move, its end,
  the held frame, the last frame. `transparent: true` shows alpha.
- `get_property {layer, path, time}` for numbers: a key's value, an ease (an eased move is behind a
  linear one early on: Easy Ease at 25% of the way gave 15.6% of the change), `evaluated` for an
  expression and `expressionError` for a broken one.

On the command line (a recipe or a step list builds in one go, so look right after the run, or
split the list and run it block by block on the saved project):

- `effectcraft-cli render-frame <project> --comp C --time S --max-side 640 --out F.png
  [--transparent]` for each moment that matters (about 20 ms a frame), or a draft render
  (`render <project> --comp C --out d.mov --format prores --prores 4444 --channels rgba
  --resolution half`) and `check_render.mjs d.mov --sheet d.jpg --times …` for one sheet.
- `get <comp> <layer> <path> --time S <project> --json` for a number (`evaluated`,
  `expressionError`), `exec expr.errors --params '{"comp":"C","time":S}' --project <project>
  --json` for every broken expression (`recipe.mjs` does this after each build), and `exec
  comp.info --params '{"comp":"C"}' --project <project> --json` for each layer's in, out and start.
- `effectcraft-cli replay` (first line `{"start":"new"}`) to find the step that fails.

## 2. After rendering: measure the file

```bash
node scripts/check_render.mjs <file | PNG folder | name_%05d.png> \
  [--expect-alpha] [--expect-clear-ends] [--expect-size 1280x720] [--expect-fps 30] \
  [--expect-seconds 5] [--sheet sheet.jpg --times 0.2,1,2.5,4.9] [--crop x,y,w,h] [--cell 480] [--json]
```

It reads the codec, profile, pixel format, size, rate, length, frame count and audio with ffprobe,
then reads every frame's alpha pixel by pixel (minimum, maximum, average opacity, which frames are
clear: no pixel above 2 of 255, so WebM's lossy trace still counts as clear). `--expect-clear-ends`
fails when the first or the last frame is not clear: use it on every overlay that comes on and goes
off (it caught a bar left on screen at the end that `--expect-alpha` passed). `--sheet` draws the
chosen frames over a checkerboard, so transparency is visible; `--crop` shows only that part of
each frame (source pixels), so a lower third or a small logo is big enough to read, and `--cell`
sets each picture's width. A single PNG is reported as a still (no rate or length). Exit 1 when an
expectation fails.

| Output | What a good one shows |
|---|---|
| ProRes 4444 overlay | `yuva444p12le`, alpha min 0 / max 255, first and last frames clear (`--expect-clear-ends`) |
| WebM overlay | `vp9`, `alpha_mode 1`, alpha min 0 / max 255, first and last frames clear (a faint trace of 1 or 2 stays: lossy alpha) |
| PNG sequence | `rgba`, the frame count = seconds × rate |
| H.264 | `yuv420p`, opaque (`--expect-alpha` fails, as it should), the size and length asked for, audio when there should be |

WebM alpha decodes only with the libvpx decoder (`-c:v libvpx-vp9`); ffmpeg's own VP9 decoder
drops it and every frame reads opaque. The script picks the right one.

## 3. Things the eye misses on a sheet

- **A colour that must be exact** (a brand colour): sample a flat area of a frame,
  `ffmpeg -v error -i f.png -vf "crop=1:1:X:Y,format=rgba" -f rawvideo - | od -An -tu1`, and
  compare with the hex. Glow changes it (`reference/effects.md`).
- **Text running out of its box** with the longest value a template will get: render a still with
  that value.
- **Sound**: `ffmpeg -i out.mp4 -af silencedetect=n=-40dB:d=0.3 -f null -` gives where sound starts
  and stops; it should start where the voice was placed.
- **Timing**: the frame count and the times of the sheet's frames, against the brief.
- **Missing footage**: `footage.check {wait: true}` before the render; a confined session shows
  footage outside its roots as missing.

## 4. Show it

Give the outputs with their full paths, the sheet, and what was measured (size, length, alpha).
Never say how it looks in motion: say what was checked and ask the user to watch it.
