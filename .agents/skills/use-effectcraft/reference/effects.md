# Effects and layer styles

EffectCraft 0.27.0 has 308 effects (280 can run on the GPU), named and laid out as After Effects
names them, in 22 categories: Blur & Sharpen, Channel, Color Correction (40), Distort (39),
Expression Controls, Generate (26), Keying, Matte, Noise & Grain, Perspective, Simulation (18),
Stylize (25), Text, Time, Transition (17), Utility (Apply Color LUT…), 3D Channel, Immersive Video,
Audio, Paint and Obsolete. `list_effects {filter}` / `effect.list {filter}` gives each one's
params: `id`, `name`, `type`, `default`, `min`/`max`, popup `options` (zero-based; JSX counts from 1).

## Adding one

- MCP: `add_effect {layer, effect: "Gaussian Blur", values: {blurriness: 20}}`, by its display name
  or id (`ec.blur.gaussian`). Values use the param ids from `list_effects`.
- Step list: `effect.apply {effect, layers: [...]}`, then `prop.set {layer, path:
  "effects/#1/<param id>", value}`. Grouped params carry their group in the path: Exposure's
  `effects/#1/master/exposure`. `effectcraft-cli props <comp> <layer> --flat` shows the exact paths.
- Effects run top to bottom on the layer; `effect.reorder`, `effect.toggle`, `effect.remove`.
- An adjustment layer (`layer.newAdjustment`) applies its effects to everything under it.

## Ones that come up in motion graphics

| Want | Effect (param ids) |
|---|---|
| darken or brighten footage under text | Exposure (`master/exposure`), Brightness & Contrast, Curves |
| a LUT | Apply Color LUT (`lut`) |
| blur, focus pull | Gaussian Blur (`blurriness`), Camera Lens Blur, Directional Blur |
| a glow on light text or lines | Glow (`based`, `threshold`, `radius`, `intensity`, `colors`, `colorA`, `colorB`), but see below |
| a wipe on or off | Linear Wipe (`completion`, `angle`, `feather`), Radial Wipe, Venetian Blinds, Gradient Wipe, Block Dissolve |
| texture, movement in a background | Fractal Noise, Turbulent Noise, Cell Pattern, Gradient Ramp, 4-Color Gradient |
| particles, weather | Particle Emitter 2D / 3D, Snowfall, Rainfall, Starfield, Bubbles |
| trails | Echo (`echoTime`, `numberOfEchoes`, `decay`) |
| key out a colour | Screen Key, Linear Color Key, Color Range, Key Cleaner, Advanced Spill Suppressor |
| controls an expression reads | Slider / Point / Color / Checkbox / Layer Control |

## Brand colours: Glow changes them, Outer Glow does not

Measured on 0.27.0, a bar filled `#e0368f` (224, 54, 143):

| Halo | The bar's own pixel |
|---|---|
| Glow effect, default (Color Channels basis) | 255, 54, 255: pushed to magenta |
| Glow effect, `based` = Alpha Channel | 255, 117, 255 |
| Glow at intensity 0 (as good as none) | 224, 54, 143 |
| Outer Glow layer style | 224, 54, 143: unchanged |

The Glow effect brightens what it glows from, the layer too; on a colour that must stay exact (a
brand colour, a logo), put the halo outside it with the Outer Glow layer style, or glow a copy
underneath. Check the colour of a flat area of the render afterwards (`reference/checking.md`).

Outer Glow's own colour defaults to a pale yellow (`layerStyles/outerGlow/color`, size 5, opacity 75):
set it, or tie it to the layer's fill with the expression `content("group").content("fill").color`,
which then follows a template's colour control too.

## Layer styles

`layer.style.add {style, layers}`: dropShadow, innerShadow, outerGlow, innerGlow, bevelEmboss,
satin, colorOverlay, gradientOverlay, stroke. They draw outside the effects and keep the layer's
own colours. Their settings are properties under `layerStyles/<style>/…` (`layerStyles/outerGlow/size`,
`…/opacity`, `…/color`; `dropShadow`'s `distance`, `size`…), read with `props --flat` like any other.
`layer.style.list`, `layer.style.remove`, `layer.style.toggle`.

They are not in a Lottie export (it warns "layer styles are not exported"); neither are most
effects ("effect not supported by Lottie (skipped)").
