# Command index: "I want to …" → the command

EffectCraft 0.27.0 has 770 engine commands. Each is `execute_command` / `command_run {id, params}`
over MCP, a line of a step list for `effectcraft-cli run --commands`, or `effectcraft-cli run <id>
'<json>'`. This is the short list that covers motion graphics work; for anything else, ask the
installed app: `list_commands {filter}` then `describe_command {id}` (MCP), or
`node scripts/probe.mjs <filter>` (the params and JSON Schema of every match). A param with `?` is
optional; an unknown param is refused with the list of the right ones.

Layers below are a name (`"Bar"`), an id (`12`), `"@12"` or `"#1"` (stack position, top = 1); a
name repeats freely, so a recipe gives each layer its own. `layers: [...]` takes several.

## Project and composition

| I want to … | Command |
|---|---|
| start empty / open / save | `file.newProject`, `open_project {path}` (MCP) or `file.open {path}`, `save_project {path}` or `file.saveAs {path}` |
| make a composition | `comp.new {name, width, height, frameRate, duration, background}` (seconds; background `#rrggbb`) |
| change its size, length, rate, background | `comp.settings {comp, width?, height?, duration?, frameRate?, background?}` |
| read what is in the project | `get_project` / `doc_inspect` (MCP), `effectcraft-cli info <project> --json` |
| read a comp's layers | `get_comp {comp}`, `get_layer {layer, flat: true}` (every property path) |
| set the work area | `comp.workArea {start, end}` |
| add a marker | `comp.addMarker {time, comment}`, `markers.set {layer?, time, comment, duration?}` |
| save one frame as a PNG | `comp.saveFrameAs {path, time, scale?}`; `effectcraft-cli render-frame` |
| look at frames without saving | `render_preview {times: [..], columns, max_side, transparent?}` (MCP: a contact sheet) |

## Layers

| I want to … | Command |
|---|---|
| text | `layer.newText {text, name, font, style, size, fill, position}` (point) or `{… box: [x,y,w,h]}` (paragraph); `reference/text.md` |
| a shape | `layer.newShape {kind: rect\|rounded\|ellipse\|star\|polygon, name, size, fill?, stroke?, strokeWidth?, fillOpacity?, position}` (position = the shape's centre) |
| add Trim Paths, Repeater and the like to a shape | `layer.addShapeItem {layer, kind: trim\|repeater\|…}` → its path (`contents/trim`) |
| a solid, a null, an adjustment layer | `layer.newSolid {name, color, width?, height?}`, `layer.newNull {name}`, `layer.newAdjustment {name}` |
| a picture, a clip or a sound | `file.import {paths: [...]}` → `layer.addItem {item: "<file name>", time?, in?, out?}` (by name: item ids share one counter with layers and properties) |
| fit a layer to the frame | `layer.transform {layer, op: fit\|fitWidth\|fitHeight\|center\|reset\|flipH\|flipV}` |
| move the anchor to an edge (scale from the left) | `layer.quickSetAnchor {point: left\|topLeft\|center\|…, layers}` |
| rename | `layer.rename {layer, name}` (a text layer's name follows its text until renamed) |
| parent / link | `layer.setParent {layers, parent}` |
| matte one layer with another | `layer.setTrackMatte {layer, matte, kind: alpha\|alphaInverted\|luma\|lumaInverted}` |
| blend mode | `layer.setBlendMode {layers, mode}` |
| a switch (3D, motion blur, collapse, …) | `layer.setSwitch {layers, switch: threeD\|motionBlur\|…, value}` |
| start a layer later | `time.set {time}` → `layer.timing {layers, op: "moveInToTime"}` → `time.set {time: 0}` (its `start` / `in` / `delta` numbers do nothing); footage or a comp: `layer.addItem {item, time}` |
| read every layer's in, out and start | `comp.info {comp}` |
| find broken expressions | `expr.errors {comp, time}` |
| nest a comp in another (a preview over footage) | `layer.addItem {item: "<comp name>", time}` with the other comp active; the nested comp's background isn't drawn |
| stretch, reverse, freeze | `layer.timeStretch {layers, percent\|duration}`, `layer.timeReverse`, `layer.freezeFrame` |
| precompose | `layer.precompose {layers, name, mode: move\|leave}` |
| split | `edit.splitLayer {layers}` |
| a mask | `layer.addMask {layer, shape: rect\|ellipse\|rounded\|polygon\|star, rect?: [x,y,w,h]}` |
| a layer style (drop shadow, outer glow, stroke…) | `layer.style.add {style: dropShadow\|outerGlow\|stroke\|colorOverlay\|…, layers}` |
| a camera / a light | `layer.newCamera {name, preset, position, poi}`, `layer.newLight {name, kind, position}`; `reference/3d.md` |

## Properties, keyframes, expressions

| I want to … | Command |
|---|---|
| read a value (and what an expression makes of it) | `get_property {layer, path, time?}` → `value` (before the expression) and `evaluated` (what renders) |
| set a value | `set_property {layer, path, value}` / `prop.set` (on an animated property it changes or adds the key at `time`: see `layers-and-keyframes.md`) |
| add keys | `add_keyframe {layer, path, keys: [{time, value}], interpolation?: easyEase\|linear\|hold}` (MCP, one call) or `prop.addKey {layer, path, time, value, timeBase?}` a key |
| ease keys | `keys.velocity {keys: [{layer, path, time}], inSpeed: 0, inInfluence: 33.33, outSpeed: 0, outInfluence: 33.33}` (Easy Ease on named keys); `keys.easyEase` works on the selection |
| change interpolation | `keys.interpolation {interpolation: linear\|bezier\|hold, keys}` |
| an expression | `set_property {layer, path, expression}` (MCP) or `prop.setExpression {layer, path, expression}`; `""` removes it |
| wiggle keys into a property | `keys.wiggle {frequency, magnitude, …}` (on the selection), or the `wiggle(f, a)` expression |
| an animation preset | `anim.applyBuiltinPreset {preset, layers}` (`anim.builtinPresets` lists 68: fadeIn, wipeInFromLeft, softGradientDrift, pulse, …) |
| a text animation preset | `layer.applyTextPreset {layer, preset: typewriter\|fadeUpCharacters\|bounceInWords\|trackingIn\|scramble\|blurIn\|jitter\|dropInLines}` |
| keys from a sound | `keys.audioToKeyframes {comp}` |

## Effects

| I want to … | Command |
|---|---|
| list effects and their params | `list_effects {filter}` (MCP) or `effect.list {filter}` |
| add one with values | `add_effect {layer, effect: "Glow", values: {…}}` (MCP); `effect.apply {effect, layers}` then `prop.set` on `effects/#1/<param>` |
| remove, turn off, reorder | `effect.remove {layer, effect}`, `effect.toggle`, `effect.reorder` |

## Templates, Lottie, rendering

| I want to … | Command |
|---|---|
| expose a property as a control | `essential.addProperty {comp, layer, path, name}` |
| save a template | `essential.exportTemplate {comp, path, name}` → `.ectemplate` |
| render a template with other values | `effectcraft-cli render --template T.ectemplate --values V.json --out …` (`reference/templates.md`) |
| export / import Lottie | `file.exportLottie {comp, path, includeExpressions?, textAsShapes?}`, `file.importLottie {path}` |
| queue a render | `renderQueue.add {comp, format, output, channels?, proresProfile?, resolution?}` |
| render the queue | `renderQueue.render {wait: true}`, then `renderQueue.list` for each item's status |
| render from the command line | `effectcraft-cli render <project> --comp C --out F --format h264\|prores\|webm\|png\|gif\|…` |
| find missing footage | `footage.check {wait: true}`, `footage.missing`, `file.relinkFootage {folder}` |
| gather a project and its files in one folder | `file.collectFiles {folder}` |
| undo | `undo` / `redo` / `history` (MCP), `edit.undo` |
