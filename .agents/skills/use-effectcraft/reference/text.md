# Text

## Making it

`layer.newText {text, name, font, style, size, fill, position | box, justify?, tracking?, stroke?}`

- **Point text**: `position: [x, y]` puts the baseline at y, centred on x by default;
  `justify: "left"` starts it at x (lower thirds), `"right"` ends it there. One line unless the
  text has `\n`.
- **Paragraph text**: `box: [x, y, w, h]` (comp pixels) wraps inside the box; `justify: "center"`
  centres each line. Use it for headlines whose length you don't control.
- `name` keeps the layer's name fixed; without it the name follows the text (and changes with it).
- `font` is the family, `style` its style name as `list_fonts {query}` / `text.fonts {query}` gives
  it (`"Inter"` + `"SemiBold"`). Inter is bundled; anything else must be installed on the computer
  that renders. Check a font is there before a build that needs it.
- Change the words later with `set_property {layer, path: "text/sourceText", value}` (keeps the
  style), or `layer.setText`.
- Measure a layer's drawn size from an expression: `sourceRectAtTime(time).width` / `.height`
  (`reference/layers-and-keyframes.md` › Expressions).

## Animating it

`layer.applyTextPreset {layer, preset}` adds a text animator, keyed from the layer's start:

| Preset | Looks like |
|---|---|
| `typewriter` | letters appear one at a time |
| `fadeUpCharacters` | letters fade in rising, one after another (lower thirds) |
| `bounceInWords` | words drop in with a bounce (headlines over footage) |
| `trackingIn` | wide letter spacing closing in, fading up (logo words) |
| `scramble` | random letters settling into the text |
| `blurIn` | letters coming out of a blur |
| `jitter` | a nervous shake that keeps going |
| `dropInLines` | each line falls into place |

- The animation starts at the layer's In point. To start it later, move the layer first, then apply
  the preset: `time.set {time: 0.35}` → `layer.timing {layers: ["Name"], op: "moveInToTime"}` →
  `time.set {time: 0}` → `layer.applyTextPreset` (`layer.timing`'s `start` and `delta` do nothing;
  `layers-and-keyframes.md` › Units).
- For more control: `layer.addTextAnimator`, `layer.addTextAnimatorProperty`,
  `text.addSelector {kind: range|wiggly|expression}`, then key the selector's start and end.
- A drop shadow (`layer.style.add {style: "dropShadow"}`) keeps white text readable over footage;
  darken the footage a little too (Exposure `master/exposure` about -0.4) instead of a heavy box.

## Text in other outputs

- Lottie keeps text as text (fonts must exist where it plays) unless `textAsShapes: true`, which
  bakes it into outlines and warns that it did.
- A template control on `text/sourceText` makes the words a value of `--values`
  (`reference/templates.md`).
