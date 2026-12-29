# Layers, properties and keyframes

## Units and coordinates

- Times are seconds. A key's `time` is the layer's own time unless `timeBase: "comp"` is given; they
  differ only for a layer that starts late or is stretched (EffectCraft's own skill says to pass
  `timeBase: "comp"` whenever you mean a moment of the comp).
- Positions are comp pixels, x right, y down, `[x, y, z]` (z is there on every layer; it matters once
  the layer is 3D). Scale is `[x%, y%, z%]`, rotation degrees, opacity 0–100, colours `#rrggbb`.
  That is what `prop.set`, `prop.addKey` and `props` use. **Inside an expression `value` is 2D on a
  2D layer**: `[value[0]*k, value[1]]` (a third number, `value[2]`, makes the expression fail with
  "expression result array must contain numbers"); on a 3D layer it has three.
- Times snap to the nearest frame (halfway goes to the earlier one: 0.35 s is 0.3333 at 30 fps).
- A layer starts at 0. To start one later: `time.set {time: 0.35}` → `layer.timing {layers: ["Name"],
  op: "moveInToTime"}` → `time.set {time: 0}`. Its keys move with it; its Out point moves past the
  comp's end, which does no harm. `layer.timing` with `start`, `in` or `delta` (numbers or
  arrays) answers null and changes nothing; `layer.slip` takes only footage or a nested comp, and
  `layer.quickOffset` needs two layers or more. Footage and nested comps start where
  `layer.addItem {item, time}` says. Read the result with `exec comp.info --params '{"comp":"C"}'
  --project p.ecproj --json` (each layer's `in`, `out`, `start`); the `props` header doesn't show it.
- `layer.newShape` puts the shape's centre at `position`. `layer.newText` with `position` puts the
  text's baseline at y (centred on x unless `justify: "left"`/`"right"`).

## Property paths

Read them, never guess them: `get_layer {layer, flat: true}` (MCP) or
`effectcraft-cli props <comp> <layer> --flat <project>` lists every path with its type and value.

| Layer | Paths that come up most |
|---|---|
| any | `transform/position`, `transform/scale`, `transform/rotation`, `transform/opacity`, `transform/anchor` |
| 3D | `transform/rotationX`, `transform/rotationY`, `transform/orientation` (once the threeD switch is on) |
| shape (made by `layer.newShape`) | `contents/group/contents/rect/size` (`ellipse`, `star`… by kind), `contents/group/contents/rect/position`, `contents/group/contents/fill/color`, `contents/group/contents/stroke/color`, `…/stroke/width` |
| shape items added later | `contents/trim/start`, `contents/trim/end`, `contents/trim/offset`, `contents/repeater/copies`, … (`layer.addShapeItem` answers with the path) |
| text | `text/sourceText`, text animators under `text/animators/…` |
| effects | `effects/#1/<param>` by position (or the effect's name), with groups in the path: Exposure's is `effects/#1/master/exposure`, Glow's `effects/#1/intensity` |
| camera | `transform/poi`, `transform/position`, `cameraOptions/zoom` |

## Setting values and keys

- `set_property` / `prop.set` on a property with no keys sets its value. On an animated property it
  changes the key at `time` (adding one there when there is none): **`effectcraft-cli set … <value>`
  with no `--time` on an animated property overwrites its key at 0.** To add only an expression to
  an animated property, use `prop.setExpression` / `set_property {expression}` with no value.
- Keys: `add_keyframe {layer, path, keys: [{time, value}, …], interpolation: "easyEase"}` sets
  several keys and their ease in one MCP call. In a step list: one `prop.addKey` a key, then ease
  them by name with `keys.velocity {keys: [{layer, path, time}, …], inSpeed: 0, inInfluence: 33.33,
  outSpeed: 0, outInfluence: 33.33}` (Easy Ease; higher influence is a longer, softer ease).
  `keys.easyEase` and most `keys.*` commands act on the selection, which a step list doesn't have.
- `get_property {layer, path, time}` gives `value` (keys and static value, before any expression)
  and `evaluated` (what the frame shows). Read `evaluated` to check an expression.
- Ids come back from every command (`{"layer": 12}`); `batch` (MCP) refers to them as `"$1.layer"`
  inside the same call. In step lists use names instead.

## Expressions

JavaScript with the After Effects expression vocabulary. Proven on 0.27.0: `time*120`, `wiggle(3,6)`,
`loopOut('cycle')`, `loopOut('pingpong', 1)`, `linear(time, a, b, from, to)`, `ease(time, a, b,
from, to)` (eased both ends: 4.45 s of a 4.3–4.8 s fade measured 78.4, not linear's 70), `value`,
`thisComp.duration`, `thisComp.layer("Name").sourceRectAtTime(time).width`,
`thisComp.layer("Accent").content("group").content("fill").color`.

- `set_property {expression}` answers with `evaluated`. A broken expression is kept but ignored
  (the frame shows the keyed value) and named in `expressionError`: `get_property` over MCP, `get
  <comp> <layer> <path> --time S <project> --json` on the command line. `exec expr.errors --params
  '{"comp":"C","time":1}' --project p.ecproj --json` lists every broken expression in a comp at
  that time; `scripts/recipe.mjs` runs it at the start, middle and end after each build and fails
  when there is one. `""` removes an expression.
- `loopOut(type)` with no count loops every key, the intro too; `loopOut('pingpong', 1)` loops only
  the last segment (a pulse after a grow-in).
- An outro that follows the comp's length, eased like the keys: `value * ease(time,
  thisComp.duration-0.85, thisComp.duration-0.5, 1, 0)` on opacity, and on a 2D layer's scale
  `var k = ease(time, thisComp.duration-0.6, thisComp.duration-0.15, 1, 0); [value[0]*k, value[1]]`
  (a bar wiping back to its anchor). A template rendered at another length still goes off at its
  end. Multiplying `value` keeps the intro's keys working underneath.
- A box that grows with its text: on the rectangle's `size`, `[Math.max(520, w + 72), 104]` where
  `w` is `thisComp.layer("Name").sourceRectAtTime(time).width` (or the larger of two lines'), and on
  its `position` `[Math.max(520, w + 72)/2 - 260, 0]` so the left edge stays put. Expressions are
  kept in templates.
- Lottie leaves expressions out unless `includeExpressions: true`, and players differ in what they
  run: bake one into keys first (`prop.convertExpressionToKeyframes`) when the Lottie must look
  the same everywhere.

## Animation presets

- `anim.applyBuiltinPreset {preset, layers}`: 23 Transitions (fadeIn, fadeOut, wipeInFromLeft,
  clockReveal, blindsOpen, pixelDissolveIn, cardFlipIn, lensPopIn…), 23 Backgrounds (on a solid:
  softGradientDrift, auroraVeil, slowFog, bokehDrift, blueprintGrid…), 22 Behaviors (wiggleSoft,
  floatUpDown, sway, pulse, heartbeat, breathe, rubberBand, blink…). `anim.builtinPresets` lists them.
- Text presets are separate: `layer.applyTextPreset` (`reference/text.md`).

## Order of a build that works

comp → background layers → the main shapes and text, each named → transforms → keys and eases →
expressions → styles and effects → template controls → render queue. Read back after each block
(`get_layer`, `render_preview` at the times that matter; on the command line `render-frame` and
`get … --json`, `checking.md` › Looking while building), not only at the end.
