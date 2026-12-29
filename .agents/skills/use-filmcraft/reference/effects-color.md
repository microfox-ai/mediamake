# Effects, colour, transitions, reframing

## Effects

`effects.list {kind:"Video"}` lists 131 video effects with their folders and parameter names (58 audio
effects with `kind:"Audio"`, 112 video and 3 audio transitions). The folders: Color Correction, Blur &
Sharpen, Image Control, Adjust, Stylize, Noise & Grain, Transform, Distort, Perspective, Keying, Generate,
Lights & Glows, Time, Immersive Video, and an Obsolete folder to avoid.

```text
effects.apply    {"clips":[46],"effect":"Gaussian Blur"}          → {"applied":[{"clip":46,"effect":"gaussian_blur","index":3}]}
effects.setParam {"clip":46,"effect":3,"param":"blurriness","value":60}
effects.setParam {"clip":46,"effect":3,"param":"repeat_edge","value":true}
```

- The effect is named by its label or its id. A parameter is set on the effect's **index** on that
  clip, which `effects.apply` returns and `sequence_inspect` lists (`motion` 0, `opacity` 1,
  `time_remap` 2, then the added ones in order). `"motion"` also works by name.
- `effects.setParam` answers `{keyframes, param, value}` with the value it accepted (a choice given by
  name comes back as its index).
- Parameters worth knowing: Gaussian Blur `blurriness`, `dimensions`, `repeat_edge`. Brightness &
  Contrast `brightness`, `contrast`. Crop `left`, `top`, `right`, `bottom`, `zoom`, `feather`. Vignette
  `amount`, `midpoint`, `roundness`, `feather`. Transform `position`, `uniform_scale`, `rotation`,
  `opacity`. Drop Shadow `opacity`, `direction`, `distance`, `softness`. Noise `amount`, `grain_size`.
  Auto Reframe `preset`, `aspect`, `offset`, `zoom`.
- `effects.remove {clip, index}`, `effects.toggleEnabled`, `effects.reset`.

## Colour

**Looks.** `lumetri.presets` lists 18 looks. Cinematic: Teal Shadows Warm Skin, Night Exterior, Golden
Dusk, Steel Blue, Hard Sun. Film Emulation: Faded Print, Silver Retention, Cross Processed, Warm
Negative. Monochrome: Neutral Mono, Hard Mono, Sepia Tone, Cold Mono. Technical: Lift Shadows, Protect
Highlights, Half Saturation, Boost Vibrance, Legal Range Squeeze.

```text
lumetri.applyPreset {"name":"Golden Dusk","clips":[15,16,17,18,19]}
```

It adds a colour grading effect (id `lumetri`) to each clip, and stays the same through save, reopen
and export.

**"Warm" means Golden Dusk** unless the user says otherwise. Measured on three shots against no look:
Golden Dusk moved the colour toward orange (Cr up 5–9, Cb down 5–9), raised the saturation (9 → 21 on a
grey dusk shot, 12 → 17 on a dark one) and kept the black and white points. Warm Negative lifted the
blacks by 8–10 levels (a faded print), warmed less, and on a colourful shot lowered the saturation
(27 → 21). Use Warm Negative for "film", "faded", "vintage" or "nostalgic", or when the shots are already
full of colour.

**Adjusting by hand.** The grading effect's parameters, set with `effects.setParam` on its index:

| Section | Parameters |
|---|---|
| Basic | `basic_on`, `temperature`, `tint`, `exposure`, `contrast`, `highlights`, `shadows`, `whites`, `blacks`, `saturation` (100 = unchanged), `input_lut` |
| Creative | `creative_on`, `look`, `look_lut`, `look_intensity`, `faded_film`, `sharpen`, `vibrance`, `creative_sat`, `shadow_tint`, `highlight_tint` |
| Curves | `curves_on`, `curve_luma`, `curve_red`, `curve_green`, `curve_blue`, `hue_vs_sat`, `hue_vs_hue`, `hue_vs_luma`, `luma_vs_sat`, `sat_vs_sat` |
| Wheels | `wheels_on`, `wheel_shadows`, `wheel_midtones`, `wheel_highlights` (+ `_l` for each one's level) |
| HSL secondary | `hsl_on`, `hsl_hue`, `hsl_hue_range`, `hsl_sat_min`, `hsl_luma_min`, `hsl_luma_max`, `hsl_soft`, `hsl_temp`, `hsl_tint`, `hsl_sat`, `hsl_hue_shift` |
| Vignette | `vignette_on`, `vignette_amount` (negative darkens), `vignette_midpoint`, `vignette_roundness`, `vignette_feather` |

Found: `exposure` 1.2, `saturation` 40, `vignette_on` true and `vignette_amount` −3 on a graded shot gave
a brighter, paler frame with darker edges, as asked. `lumetri.setSection {clip, section, on}` switches a
whole section.

**LUTs.** `lut.import {path, name}` then `lumetri.setLook {clip, lut:"lib:<id>"}` (creative) or
`lumetri.setInputLut` (technical, e.g. a log camera). Or give a `.cube` path directly. `lumetri.exportCube
{clip, path}` writes the grade as a LUT for another program. `lumetri.applyMatch {clip, referenceTime}`
matches a shot to the frame at that time.

Grade the shots of one scene together (`clips:[…]`), check a frame of each, and keep skin natural. A look
that crushes the shadows hides detail in a dark shot: look at the darkest shot's frame.

## Transitions

```text
sequence.applyVideoTransition {"clip":15,"effect":"Cross Dissolve","frames":12,"edge":"out","align":"center"}
sequence.applyVideoTransition {"clip":15,"effect":"Dip to Black","frames":15,"edge":"in","align":"start"}
sequence.applyVideoTransition {"clip":19,"effect":"Dip to Black","frames":20,"edge":"out","align":"end"}
```

- **A Dip to Black on one edge is half black, half fade.** Found: 30 frames on the first clip's in edge
  gave 15 frames of pure black, then a 15-frame fade up; 40 frames on the last clip's out edge gave a
  20-frame fade down, then 20 frames of black. Ask for twice the fade you want (a 0.5 s fade at 30 fps
  is `frames: 30`).
- `edge` is the clip's edge, and `align:"center"` puts the transition across the cut. A centred
  transition needs spare frames in both clips' sources past the cut (handles): place shots with a
  `sourceIn` after the file's start so there is room.
- `align:"start"` on the first clip's in edge fades up from black, and `align:"end"` on the last clip's
  out edge fades out.
- 112 video transitions: dissolves (Cross, Film, Additive, Dip to Black / White / Color, Morph Cut), wipes,
  slides, pushes, zooms, glitch and light-leak styles. `effects.list {kind:"VideoTransition"}` lists them.
  Keep a cut's transitions to one or two kinds.
- `sequence.setTransition {transition, frames, align}` changes one, and `sequence.removeTransition
  {transitions}` removes them.

Found: four 12-frame dissolves and two dips, each visible in the frames at the cut, kept through reopen.

## Vertical shots in a wide frame (and wide shots in a tall one)

Most library footage is 9:16. Filled into a 16:9 frame, a 9:16 shot shows only a band about a third of
its height, from the middle: hands at the bottom of the shot or a face at the top are cut off. Move the
crop to what matters. The `motion` anchor is the source's centre and the default position is the frame's
centre, so with the shot filled:

- shown height = the source's height × scale / 100 (`clip.fillFrame` answers the scale);
- to keep the source's fraction *f* in the middle (0 = its top edge, 0.5 = its middle, 1 = its bottom),
  `position` y = H/2 + (0.5 − *f*) × shown height;
- clamp y between H − shown/2 and shown/2, so no edge of the picture comes into the frame.

```text
effects.setParam {"clip":15,"effect":"motion","param":"position","value":[640,815]}   # 1080×1920 at 118.5 %: f = 0.3
```

Found: a 1080×1920 and a 1440×2560 shot filled into 1280×720 both showed 2275.6 px of height. `f` 0.3 put a
pair of hands in frame, `f` 0.24 a face, and both stayed there through the export. In `build_cut.mjs`
it is `"focusY": 0.3` on the shot (`focusX` for a wide shot in a tall frame, the same with widths). Look
at a frame of each shot first to choose *f*, and again after. When there is no one place to keep (a
subject that moves, two people far apart), use fit with a blurred fill of the same shot behind it
(below), shot by shot.

## Reframing a whole sequence 9:16 ↔ 16:9

**A wide version of a vertical cut (blurred fill)**, proven:

1. `file.newSequence {width:1280, height:720, fps}` (the wide frame).
2. Place the vertical sequence twice, nested: once on V1 with its audio (`audioTrack:"A1"`), once on V2
   with `audio:false`.
3. V1: `clip.fillFrame`, then Gaussian Blur (`blurriness` 50–80, `repeat_edge` true) and Brightness &
   Contrast (`brightness` about −30), so the background stays behind the picture.
4. V2: `clip.fitToFrame`, the sharp picture in the middle.
5. Captions and titles inside the vertical sequence come along. Wide captions or titles go on V3.

**A vertical version of a wide cut**: a 1080×1920 (or 720×1280) sequence, the wide sequence nested with
`clip.fillFrame` (it crops the sides), then move the picture to the subject with
`effects.setParam {effect:"motion", param:"position", value:[x, y]}`, keyframed when the subject moves.
Or the same blurred-fill layout with the wide picture fitted in the middle. Auto Reframe
(`effects.apply {effect:"Auto Reframe"}`) is there too. Check frames across the whole cut, since a
subject can leave the crop.
