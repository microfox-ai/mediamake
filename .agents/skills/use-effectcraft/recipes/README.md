# Recipes

Each recipe is a step list: one engine command a line, `{"command": "<id>", "params": {…}}`, the
format `effectcraft-cli run --commands` reads, with `#` comment lines and `{{TOKENS}}` for what
changes from job to job. Run one with `scripts/recipe.mjs`, which puts the values in, drops the
comments (`run --commands` takes none) and keeps the resolved steps beside the project:

```bash
node scripts/recipe.mjs recipes/lower-third.jsonl --tokens                 # what it needs, with defaults
node scripts/recipe.mjs recipes/lower-third.jsonl --out=<job folder> \
  --set "NAME=Alex Rivera" --set "TITLE=Head of Motion" --set BAR=#121518 --set ACCENT=#1FB5A8
node scripts/recipe.mjs recipes/preview-over-footage.jsonl --project=<job folder>/lower-third.ecproj \
  --out=<job folder> --set FOOTAGE=<a clip with no people>      # builds on a copy of that project
```

It writes `<job folder>/<recipe>.ecproj` and `<recipe>.run.jsonl`, and every render or export the
recipe asks for, then prints each output. After the build it checks every expression in the comps
the recipe made or changed (`expr.errors` at the start, middle and end) and exits 1 naming each
broken one: the app keeps a broken expression but ignores it, so the render would look nearly right.
For a template it writes `<template>.values.json` and prints the line, with the CLI's full path,
that renders the next one. It removes the empty `.effectcraft-cleanup-*` folders the renders leave
and says that their "Access is denied" warning is harmless. A run that fails at a step saves nothing.

Check every output with `scripts/check_render.mjs` (an overlay with `--expect-alpha
--expect-clear-ends`) before anyone hears of it. A recipe is a start, not a finished design: change
the steps (sizes, fonts, times) in a copy beside the job, never here.

| Recipe | Makes | Outputs | Proven with |
|---|---|---|---|
| `lower-third.jsonl` | A dark bar (BAR) with an accent strip (ACCENT): the strip grows, the bar wipes on from under it and grows with the longer line, the name fades up letter by letter from 0.35 s, the title in the accent colour fades in; every key eased, and an `ease()` way off tied to the comp's length; Name / Title / Accent Color / Bar Color as template controls | ProRes 4444 and WebM VP9, both with alpha, `lower-third.ectemplate` and its values file | first and last frames clear in both; the template rendered with a longer name and another accent, which the title followed |
| `preview-over-footage.jsonl` | A Preview comp added to a copy of an overlay's project: a clip fitted and darkened, the overlay comp nested above it by name, starting AT seconds in | H.264 | the lower third over a library clip with no people, its way off inside the preview |
| `logo-sting.jsonl` | A ring drawing itself on (Trim Paths), a mark that grows in, spins and pulses on a loop, a word tracking in | H.264 and a Lottie JSON | another word and colour; the Lottie read back with `file.importLottie` |
| `title-over-footage.jsonl` | A clip fitted to a 9:16 (or 16:9) frame and darkened, a headline in a box bouncing in word by word with a drop shadow | H.264 | a library clip with no people, read where it is, added by its file name, started 2 s into itself |

Writing one:

- Steps are plain JSON once the tokens are in: a string token sits inside quotes, a number or a
  colour without them, and there are no sums (`720-120` is not JSON: give the result its own token).
- Refer to layers by the names the recipe gives them (`"layer": "Bar"`), never by id: ids change
  with every build. Items (imported files, comps), layers and properties share one id counter, so
  an item's number is never known in advance: add an imported file by its file name
  (`"item": "{{FOOTAGE|basename}}"`: `|basename` puts in the file name of a path token) and a comp
  by its name.
- Keys get eased (`keys.velocity` by layer, path and time, after the keys); a way off tied to the
  comp's length uses `ease()`, not `linear()`. In an expression a 2D layer's `value` is 2D.
- To start a layer later: `time.set {time}`, `layer.timing {op: "moveInToTime"}`, `time.set
  {time: 0}` (`layer.timing`'s numbers do nothing), then its text preset.
- Footage in a recipe's test never shows a real person a made-up name would be put on.
- A `# default NAME=value` comment gives a token its default; a token without one must be set.
- A recipe that renders ends with `renderQueue.add` for each output, then one
  `renderQueue.render {"wait": true}`; outputs go under `{{out}}`.
- `effectcraft-cli replay <file>` also reads comment lines and runs a list step by step, reporting
  each one (`ok` or the error): use it to find which step of a long list fails. Its first line
  must say where it starts, `{"start":"new"}` (it takes no `--empty`), so replay a resolved run as
  `{"start":"new"}` followed by `<recipe>.run.jsonl`. It saves nothing.
