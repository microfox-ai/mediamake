# Templates: build once, render many

A template (`.ectemplate`) is a comp with some of its properties exposed as named controls (the
Essential Graphics panel). One build, then each new name, title or colour is one command that
needs no project and no MCP session. Proven on 0.27.0: a lower third with Name, Title, Accent Color
and Bar Color rendered with other values (a longer name, another accent that the title's colour
followed) as ProRes 4444 and WebM with alpha, and as a still.

## Making one

```jsonl
{"command":"essential.addProperty","params":{"comp":"Lower Third","layer":"Name","path":"text/sourceText","name":"Name"}}
{"command":"essential.addProperty","params":{"comp":"Lower Third","layer":"Bar","path":"contents/group/contents/fill/color","name":"Bar Color"}}
{"command":"essential.exportTemplate","params":{"comp":"Lower Third","path":"<folder>/lower-third.ectemplate","name":"Lower Third"}}
```

- Any property can be a control: text (`text/sourceText`), a colour, a slider (a scalar such as
  opacity or a size), a point. Name each control the way the values file will say it.
- **A text's colour is not a property** (the `fill` given to `layer.newText` has no path), so it
  can't be a control as it is. Give the text a Color Overlay style and use its colour:
  `layer.style.add {style: "colorOverlay", layers: ["Title"]}`, then either expose
  `layerStyles/colorOverlay/color` as the control ("Title Color"), or tie it to another control's
  colour with an expression, `thisComp.layer("Accent").content("group").content("fill").color`,
  so one Accent Color drives the strip and the title. Both proven in a rendered template.
- Keys and expressions travel with the template. Make the design survive other values before you
  export it: a box that grows with its text and an outro tied to `thisComp.duration`
  (`reference/layers-and-keyframes.md` › Expressions), so a long name or another length needs no
  rebuild.
- Keep the `.ecproj` it was made from beside it: the template is for rendering, the project for
  changing the design. Where they go: the brand kit's `effectcraft/` folder when the graphic is a
  brand's (ask which brand; a kit is a folder under the workspace's `brands/`, named by the
  `name` in its `brand.json`), else beside the job in `out/<slug>/`, with an offer to move it
  into a kit later.
- `scripts/recipe.mjs` writes `<template>.values.json` with the template's values as built and
  prints the line that renders the next one, with the CLI's full path.
- `essential.list` reads a comp's controls; `essential.templateInfo` a template's.

## Rendering one

On Windows `effectcraft-cli` is not on the PATH: write the line with its full path (`node
scripts/find_cli.mjs` prints it, usually `%LOCALAPPDATA%\Programs\ArtCraft\EffectCraft\effectcraft-cli.exe`),
and give the user that line, the values file to copy and the folder, so the next name needs no session.

```bash
# values.json: {"Name": "Sam Okafor", "Title": "Producer", "Accent Color": "#2a7de1"}
effectcraft-cli render --template lower-third.ectemplate --values values.json \
  --out sam.mov --format prores --prores 4444 --channels rgba
effectcraft-cli render --template lower-third.ectemplate --values values.json \
  --out sam.webm --format webm --channels rgba
effectcraft-cli render-frame --template lower-third.ectemplate --values values.json \
  --time 2 --out sam-2s.png --transparent
```

- Controls are matched by name, ignoring case. A name the template doesn't have fails with exit 1
  and lists the controls it does have: read that list rather than guessing.
- A control left out keeps the template's own value.
- Colours are `#rrggbb` strings, text plain strings (quotes inside are fine in JSON).
- For a batch (every speaker of an event), write one values file a person and render each to its
  own file name; check each output (`scripts/check_render.mjs --expect-alpha --expect-clear-ends`),
  not just the first. A render outside `recipe.mjs` leaves an empty `.effectcraft-cleanup-*`
  folder: delete it.

## In a project instead

Inside a project the same controls are set with `essential.set {layer, control, value}` on an
instance of the comp (`essential.instance`), when the lower third has to sit in a longer edit.
