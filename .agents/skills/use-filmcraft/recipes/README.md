# Recipes

Starting points for the usual jobs. Copy one into the job's folder, put in the real paths and words, and
run it. Each was run on filmcraft-cli 0.21.1 in this shape (with real files) and its export checked.

| Recipe | What it makes | Run it with |
|---|---|---|
| `rough-cut.json` | a 9:16 cut from 4–5 clips: in points, fill, dissolves, dips, a look, a title with fades, a music bed with fades, markers, a review export (CRF 26) at −14 LUFS | `node scripts/build_cut.mjs rough-cut.json` |
| `wide-teaser.json` | a 15 s 16:9 teaser from four 9:16 shots: lengths in frames that add up to 450, `focusY` on the shots whose subject sits high, dissolves, dips, Golden Dusk, a title with fades, a music bed at −16 LUFS | `node scripts/build_cut.mjs wide-teaser.json` |
| `captioned-short.json` | the same with a voice line ducking the music, captions from an SRT burned in plus a sidecar, a lower third | `node scripts/build_cut.mjs captioned-short.json` |
| `wide-from-vertical.txt` | a 16:9 version of a 9:16 sequence with a blurred fill, in the same project | MCP calls in order, on `mcp --project <cut>.fcproj` |
| `review-and-master.txt` | a short review export around a change, the whole cut, the master, stills, the sound alone, captions, an EDL | the CLI, one line each |

- Paths in a spec are absolute, or relative to the spec file. Library clips go in through
  `mm media use <id> <slug>` first, and the spec points at the copies.
- Passes nobody has seen yet: `--draft` writes into `drafts/` beside the spec, over the last draft. A
  round the user has seen is a new file (`-2`, `v2`): `build_cut.mjs` refuses to write over one.
- Lengths are whole frames. A length in seconds is snapped to the nearest frame (3.75 s at 30 fps is
  112.5 frames, placed as 113), or give `"frames"`. Put the wanted total in `"length"` and the script
  warns when the cut misses it: 15 s at 30 fps is 450 frames, so four shots are 112 + 113 + 112 + 113.
- A dip (`fadeInFrames`, `fadeOutFrames`) is half black, half fade: ask for twice the fade you want. In
  `rough-cut.json`, 30 and 40 give a 0.5 s fade in and a 0.67 s fade out; in `captioned-short.json`, 24 and
  36 give 0.4 s and 0.6 s.
- A vertical shot in a wide frame: `"focusY"` on the shot (0 its top, 1 its bottom) keeps that part of
  it in the crop. `"focusX"` does the same across for a wide shot in a tall frame.
- The title: `at` and `seconds` place it, `fadeIn` and `fadeOut` (seconds) fade it.
- A look's name is copied exactly from `lumetri.presets` (some have a comma: "Teal Shadows, Warm Skin").
- Times are seconds in the specs. In MCP calls, ticks are 254 016 000 000 a second, or `{"seconds": n}`
  (floored to a frame for a length) or `{"frame": n}`.
- Exports in the recipes are reviews: 720p or less at CRF 26. The master is made once, after sign-off, to
  the user's spec.
- Check every export: `node scripts/check_render.mjs <export> --expect-seconds … --expect-size … --lufs …
  --sheet sheet.jpg`, then look at the sheet.
