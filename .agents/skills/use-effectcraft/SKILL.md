---
name: use-effectcraft
description: Make motion graphics in EffectCraft, the open-source After Effects-style compositor (compositions, layers, keyframes, expressions, 308 effects, text animators, shape layers, 3D cameras and lights, Essential Graphics templates, a render queue), through its MCP server or its command line (effectcraft-cli), with no window needed — animated title cards, lower thirds and name straps, logo stings and reveals, text over footage from the media library, kinetic headlines, overlays rendered with real alpha (ProRes 4444, WebM VP9 or PNG sequences) for FilmCraft, Premiere, Resolve or Remotion, H.264 videos at 720p, GIFs, Lottie files for apps and sites (and Lottie brought in to change), 3D camera moves around text, and templates built once and rendered again with new names, titles and colours by one command. Every render is checked by measuring it (size, rate, length, alpha) and by looking at its frames, since Claude can't watch it; the .ecproj goes to the user to finish by hand in the EffectCraft app, and their changes come back. Use when the user says "make a lower third / name strap for …", "an animated title card", "a logo sting / logo reveal / logo animation", "an intro / outro animation", "put a headline over this clip", "an overlay with transparency / alpha", "a ProRes 4444 / WebM with alpha", "render it as a PNG sequence", "make it a template so I can change the name", "one for each speaker", "export it as Lottie", "import this Lottie", "a 3D camera move around the text", "add a glow / wiggle / bounce", "do it in EffectCraft", "open it in EffectCraft", "/use-effectcraft", or when another skill needs a graphic with alpha or a templated motion graphic instead of hand-written animation code. Not for whole videos written as code (Remotion, make-kinetictype and the other make-* video skills), still designs, thumbnails and posters (use-figcraft), cutting clips on a timeline, captions and grading an edit (use-filmcraft), or audio (use-soundcraft).
metadata:
  version: 0.1.0
---

# use-effectcraft

EffectCraft (github.com/storytold/effectcraft, MIT or Apache-2.0, part of ArtCraft) is a motion
graphics compositor in Rust, modelled on After Effects: compositions of layers (text, shapes,
solids, footage, cameras, lights), keyframes and expressions, 308 effects and layer styles, text
animators, Essential Graphics templates and a render queue. Its projects are `.ecproj` files; its
command line, `effectcraft-cli`, runs every one of its 770 commands with no window and serves them
over MCP; the EffectCraft app opens the same projects to change by hand. All of it is local: no
account, no key.

Where this comes from: the steps EffectCraft's own agent skill gives (`.opencode/skills/effectcraft`
in its repo, MIT or Apache-2.0) are kept here — read the project and keep the ids, find commands
with a filter and read their schema, `comp.new` then `layer.newText`, read a property before and
after setting it, `prop.addKey` with `timeBase: "comp"`, `render_preview` and `save_project`,
check each queued render's result, read Lottie export warnings, and its `scripts/probe.sh`,
copied unchanged. Everything else (file access, the recipes, templates, alpha, colours, 3D, the
live app, the scripts and every rule in section 4) was found by running it on effectcraft-cli
0.27.0, through the MCP server and the command line, and measuring the results. The folder:

| | What | Read it when |
|---|---|---|
| `reference/command-index.md` | "I want to …" → the command, for every common task | finding a command |
| `reference/layers-and-keyframes.md` | units, property paths, setting values and keys, easing, expressions, presets | building or animating anything |
| `reference/text.md` | point and paragraph text, fonts, the eight text presets | any text |
| `reference/effects.md` | the effect catalog, adding effects, layer styles, why Glow shifts colours | effects or a halo |
| `reference/3d.md` | 3D layers, a camera move, lights, what Lottie drops | a camera move |
| `reference/templates.md` | Essential Graphics controls, exporting and rendering a template with values | a graphic that will be reused |
| `reference/render-and-files.md` | file access (roots), the render queue, every format, Lottie, projects | getting anything in or out |
| `reference/checking.md` | what to look at and measure for each output | before the first render |
| `recipes/` + `README.md` | step lists to copy: a lower third with alpha (and its template), a preview of an overlay over footage, a logo sting with Lottie, a headline over footage | starting a job of that kind |
| `scripts/check_render.mjs` | probe, alpha measure (and clear first and last frames), checkerboard contact sheet, cropped for small graphics | checking every output |
| `scripts/recipe.mjs` | runs a recipe with its tokens filled in, saves the project and the resolved steps, fails on a broken expression, prints a template's next-render line | running a recipe |
| `scripts/probe.mjs` | the installed version and counts, or a command's params and schema (`probe.sh`'s two questions, on any system) | checking the install, reading a command |
| `scripts/find_cli.mjs` | where `effectcraft-cli` is on this computer | used by the other scripts |
| `scripts/probe.sh` | EffectCraft's own probe, unchanged (macOS / Linux, the CLI on the PATH) | the same, in a POSIX shell |

## 1. First: check the MCPs

| MCP | Need | Used for | Without it |
|---|---|---|---|
| `mcp/effectcraft` | required | Building, changing, checking and rendering compositions (`effectcraft-cli` alone does the same with step lists and recipes) | Nothing to work with: install it first |

- The MCP's tools (28): `get_state`, `agent_folders`, `get_project`, `doc_inspect`, `get_comp`,
  `get_layer`, `get_property`, `set_property`, `add_keyframe`, `add_effect`, `list_effects`,
  `list_fonts`, `list_commands`, `describe_command`, `execute_command`, `command_list`,
  `command_run`, `batch`, `command_batch`, `render_preview`, `render_frame`, `open_project`,
  `save_project`, `undo`, `redo`, `history`, `run_script`, `script_ui`; attached to the app's window
  also `screenshot`, `ui_elements`, `control` and the UI tools (`mcp__effectcraft__…`; a connector
  added another way has another prefix: match the names, load deferred ones with ToolSearch).
- **Then `agent_folders`.** `read_folder: null, write_folder: null` means the server can read and
  write no file: every save, import and render will be refused. It was added without roots; re-add
  it (below) or work through the command line, which is not confined.
- Or the command line: `node scripts/find_cli.mjs` (the PATH, then the install folders: on Windows
  `%LOCALAPPDATA%\Programs\ArtCraft\EffectCraft\effectcraft-cli.exe`, on a Mac `~/.local/bin`),
  then `node scripts/probe.mjs` for the version and what it has.
- The app, for changing by hand: `effectcraft.exe` beside the CLI on Windows, EffectCraft.app on a
  Mac (the release's `.dmg`).
- The checks need `ffmpeg` and `ffprobe` (`mm doctor` looks for them) and Node.

Missing: with the user's yes for the download, install it from MediaMake (`mm items install
mcp/effectcraft --yes` on a computer signed in to MediaMake, else the prompt "Set up mcp/effectcraft
from MediaMake by following https://github.com/microfox-ai/mediamake/blob/main/install.md"). It names
the release file for this computer (the MSI on Windows, the signed `effectcraft-cli` zip into
`~/.local/bin` on a Mac, the tarball on Linux; check it against the release's `SHA256SUMS.txt`) and
adds the server, but without roots. Added without roots, or by hand: `claude mcp remove effectcraft
--scope user`, then add it with roots, so it can save and render:
`claude mcp add --scope user effectcraft -- "<full path to effectcraft-cli>" mcp
--automation-read-root "<media library>" --automation-write-root "<workspace>"` (the library from
`~/.mediamake/config.json`, the workspace from `mm workspace`; a full path, since the Claude app may
not share the shell's PATH). Its tools come in the next session; the command line works at once.

## 2. Four ways to drive it

| | How | Best for |
|---|---|---|
| MCP | `execute_command` / `command_run {id, params}`, `batch {steps}` (one undo step; `"$1.layer"` refers to step 1's answer), `get_layer {flat: true}`, `set_property`, `add_keyframe {keys, interpolation}`, `render_preview {times}`, `save_project`. One project stays open between calls | building step by step while looking at contact sheets |
| Step list / recipe | JSON lines, one `{"command", "params"}` a line, run with `effectcraft-cli run --commands <file> --empty --save-as <job>.ecproj --json`; with tokens and comments, `node scripts/recipe.mjs <recipe> --out=<job> --set K=V` | whole builds, repeatable jobs; keep the list beside the project |
| Template | `effectcraft-cli render --template <t>.ectemplate --values <v>.json --out … --format …` | the same graphic with other words or colours, any number of times |
| Live app | the window the user has open (the ArtCraft Launcher's Settings › AI agents switch on: plain `mcp` finds it), or the app started with a control port, `effectcraft --control 9877 <project>`, and a server attached to it (`mcp --bridge 9877`, deprecated but working) | changing what the user is looking at; screenshots of the app |

The command line also reads and writes single properties (`props <comp> <layer> --flat`, `get …
--time S`, `set … --save`), renders (`render`, `render-frame`) and runs After Effects-style scripts
(`script --eval '<js>' <project>`, `script F.jsx`), which an MCP session refuses while confined.

## 3. The loop: brief → start → build → check → show → hand over → bring back

1. **Brief**: what it is (a lower third, a sting, a title over a clip), its words, the size (16:9 or
   9:16, 720p unless asked), its length, the brand (colours as hex, fonts, logo file), where it goes
   (an editor needs alpha: ProRes 4444; Remotion or the web: WebM with alpha; a post: H.264; an app:
   Lottie) and whether it will be reused with other words (then it is a template). Say what you took
   a loose word to mean ("a glow" as an outer glow that keeps the colour, "quick" as under a second
   in) so the user can correct it. Ask which brand it is for, then read its kit (How it fits
   MediaMake, below) and the user's notes (`mm notes use-effectcraft`).
2. **Start** in the job's folder (`out/<slug>/` in the workspace): a recipe that fits
   (`recipes/README.md`), or `comp.new` with the brief's size, rate and length. Footage and logos
   come from the media library (`mm media find`), read where they are, never copied in by hand.
   Never put a name or a title over an identifiable real person who isn't that person, in a test or
   a preview either: use a clip without people, the user's own footage, or a plain or blurred
   background. `mm media find <words>
   --kind=footage --json` has no orientation flag: keep the clips whose `width` is more than their
   `height` for 16:9, and look at a few frames of one before using it.
3. **Build** in this order: the layers, each named → their transforms → keys and eases →
   expressions → styles and effects → template controls → the render queue
   (`reference/layers-and-keyframes.md`). Look after each block at the moments that matter, and read
   numbers back: over MCP, `render_preview {times}` and `get_property` (its `evaluated` for an
   expression); on the command line, `render-frame <project> --comp C --time S --out f.png` for each
   moment (or a draft render and `check_render.mjs --sheet --times …`), `get <comp> <layer> <path>
   --time S <project> --json` for a number and `exec comp.info --params '{"comp":"C"}' --project <p> --json`
   for every layer's in, out and start (`reference/checking.md` › Looking while building).
4. **Check** every output before the user hears of it (`reference/checking.md`):
   `node scripts/check_render.mjs <file> --expect-alpha --expect-clear-ends --expect-size …
   --expect-seconds … --sheet <file>.jpg --times …` (`--crop x,y,w,h` to read a small graphic),
   then look at the sheet. `--expect-clear-ends` is for anything that comes on and goes off: it
   fails a bar left on screen at the end. A brand colour is sampled, not eyeballed. Fix and render
   again as a new file.
5. **Show**: the outputs with their full paths, the contact sheet, what was measured (format, size,
   length, alpha), and for a template the line that renders the next one, with the CLI's full path
   (on Windows it is not on the PATH: `recipe.mjs` prints the line, and `node scripts/find_cli.mjs`
   gives the path). Never say how it moves: say what was checked and ask the user to watch it.
6. **Hand over and bring back** (section 5) when the user wants to change it by hand.

## 4. The rules that cost the most time (all proved on 0.27.0)

1. **A headless MCP session without roots touches no file.** Every save, import, footage read and
   render is refused, and scripts are refused while any confinement applies. Roots:
   `--automation-read-root` (repeatable) and `--automation-write-root` (one on plain `mcp`; several
   only with `--headless`, else it exits with "plain mcp takes one --automation-write-root"). Paths
   in params must be absolute and inside them. `agent_folders` says what is in force.
2. **Footage outside the read roots is "missing"**, and rendering it is refused ("Footage cannot be
   read …"). Check with `footage.check {wait: true}` before rendering; the command line is not
   confined.
3. **Easing is not the default.** `prop.addKey` keys are linear. Ease them: `add_keyframe {…,
   interpolation: "easyEase"}` over MCP, `keys.velocity {keys: [{layer, path, time}], inSpeed: 0,
   inInfluence: 33.33, outSpeed: 0, outInfluence: 33.33}` in a step list (`keys.easyEase` needs a
   selection, which a step list doesn't have).
4. **Setting a value on an animated property sets a key.** `effectcraft-cli set … <value>` with no
   `--time` overwrote the key at 0. To add only an expression, use `prop.setExpression` /
   `set_property {expression}` without a value.
5. **A broken expression fails silently.** It is kept but ignored, and the render shows the keyed
   value. `get_property` (MCP) and `get <comp> <layer> <path> --time S <project> --json` (CLI)
   name it in `expressionError`; `expr.errors {comp, time}` lists every broken one in a comp (`recipe.mjs`
   runs it after each build and fails). Read `evaluated`, not `value`, which is the keyed value
   under the expression. Inside an expression `value` has the property's own size: on a 2D layer
   Scale and Position are 2D (`[value[0]*k, value[1]]`; a third number is an error).
6. **`loopOut()` with no count loops every key, the intro too** (a pulse after a grow-in shrank
   back to nothing). Loop the last segment: `loopOut('pingpong', 1)`.
7. **The Glow effect changes the layer's own colour** (a pink bar measured from 224, 54, 143 to
   255, 54, 255). For a halo that keeps a brand colour exact, use the Outer Glow layer style, and
   set its colour (a pale yellow by default) or tie it to the fill with an expression.
8. **Fixed-size boxes break with long words.** Tie a bar's size to its text with
   `sourceRectAtTime` and an outro to `thisComp.duration` before exporting a template; both
   travel in the template (`reference/layers-and-keyframes.md` › Expressions).
9. **Shape and text positions are centres and baselines.** `layer.newShape` puts the shape's centre
   at `position`; `layer.newText` puts the baseline at y, centred unless `justify` says otherwise.
   To scale a bar from its left edge, `layer.quickSetAnchor {point: "left"}` first.
10. **Paths are read, not guessed**: `get_layer {flat: true}` / `props --flat`. Effects carry their
    groups (`effects/#1/master/exposure`); shapes made by `layer.newShape` sit under
    `contents/group/contents/…`.
11. **WebM alpha needs the libvpx decoder to be seen**: ffmpeg's own VP9 decoder reads every frame
    as opaque. `check_render.mjs` uses the right one. WebM alpha is lossy (a trace stays in "clear"
    frames); ProRes 4444 is exact.
12. **Step lists take no comments, no sums and no item numbers.** `run --commands` refuses a `#`
    line (recipes go through `recipe.mjs`, which drops them; `replay` reads them, after a first
    line `{"start":"new"}`), and `720-120` is not JSON. Items, layers and properties share one id
    counter, so an imported file is never "item 2": name it (`layer.addItem {item: "<file name>"}`,
    or a comp's name) or read the id back.
13. **Lottie keeps shapes, text and keys only.** Layer styles, most effects (Glow), cameras and
    lights are dropped or turned into hidden nulls, expressions only go with `includeExpressions`:
    read the export's `warnings` and plan a Lottie piece without them.
14. **Renders leave empty `.effectcraft-cleanup-*` folders** in the output folder (on Windows with a
    "Could not retire … Access is denied" warning). The warning is harmless and the folders empty:
    `recipe.mjs` says so and removes them; after a render of your own, delete them.
15. `renderQueue.preflight`, described in the docs on EffectCraft's main branch, is not in 0.27.0
    ("unknown command"): check missing footage with `footage.check` instead. When a command from
    the docs is refused, ask the installed version (`describe_command`, `node scripts/probe.mjs`).
16. **A layer starts later by moving the time, not by `layer.timing`'s numbers.** `layer.timing`
    with `start`, `in` or `delta` answers null and changes nothing, and `layer.newText` /
    `layer.newShape` take no start. What works: `time.set {time}` → `layer.timing {layers,
    op: "moveInToTime"}` → `time.set {time: 0}`; the layer's keys move with it (apply a text
    preset after the move), and its Out point moves past the comp's end (harmless). Footage and
    nested comps take `layer.addItem {time}`. Check with `comp.info`: the `props` header does not
    show the move.
17. **Times snap to frames.** A key or a move lands on the nearest frame (0.16 s → 0.1667 at
    30 fps; one halfway between two, like 0.35, on the earlier: 0.3333); `get` reports the snapped
    time. Read keys back by the snapped time.

## 5. Hand it to the user, and bring it back

1. Save the project in the job's folder as its own file and open it for them:
   `effectcraft --control 9877 <project>` (Windows: `effectcraft.exe` beside the CLI; a Mac:
   `open -a EffectCraft --args --control 9877 <project>`). The control port lets a session attach
   while they work; with the Launcher's AI agents switch on, plain `mcp` finds the window by itself.
2. Tell them what is where (the comp's name, the layers by name, the template controls in Essential
   Graphics) and to save with Ctrl+S / ⌘S. While the app is open, change the project only through
   the app (an attached session), never by writing the file under it.
3. Attached, `screenshot {path}` shows the window and `screenshot {panel: "Timeline"}` one panel;
   `doc_inspect` reads the live project. A live edit is undone with `undo` if they don't want it.
   Quit only an app you started yourself (`control {method: "app.quit"}`), never theirs.
4. Back: open their saved project (`open_project`, or the CLI with the project), read what changed
   (`get_comp`, `get_layer`), render and check as in step 4 of the loop. A new build is a new file
   and every render a new version; earlier ones stay.

## How it fits MediaMake

- Projects, renders and job folders live in the workspace (`mm workspace`): `out/<slug>/` for a
  job's `.ecproj`, its recipe run and its outputs. Footage, logos and fonts come from the media
  library (`mm media find`, `mm media use`), read in place.
- A name or a title never goes over an identifiable real person who isn't that person, in a preview
  either: for a test, use a clip without people, the user's own footage or a plain background, and
  put a real person's name only over that person, in footage the user gave for it.
- An overlay with alpha is a part of something bigger: ProRes 4444 for FilmCraft (use-filmcraft)
  or another editor, WebM with alpha for a Remotion project (make-* skills place it as a video
  layer). Ask where it goes before choosing the format.
- A brand's kit is a folder under the workspace's `brands/` (`mm workspace` gives where): the
  folder's name can be an id, so the brand is the `name` in its `brand.json`; its `colors.json`
  lists `{name, hex}` and `fonts/` its font files (use a font `list_fonts` shows). Ask which brand
  when the brief doesn't say.
- A reusable graphic (a show's lower third, a channel's end card) is a template. With a brand kit,
  keep the `.ectemplate`, its `.ecproj` and its values file in the kit's `effectcraft/` folder, so
  the next video only renders. With none, keep them beside the job in `out/<slug>/` and offer to
  move them into a kit once there is one.
- A test or a demo render is not a production. Deliver to channel folders only what the user
  approved (`mm media deliver`).

## Where it runs

| Step | Needs | A person's yes | Safe to repeat | Without it |
|---|---|---|---|---|
| 1. Check it is there | nothing | no | yes | - |
| 2. Brief and start | nothing | no | yes | - |
| 3. Build | `mcp:effectcraft` | no | yes | a to-do for a place with EffectCraft |
| 4. Check | `mcp:effectcraft` | no | yes | a to-do for a place with EffectCraft |
| 5. Show | nothing | no | yes | - |
| 6. Hand it to the user | `mcp:effectcraft`, `app:effectcraft` | no | yes | a to-do: open the project in EffectCraft on the user's computer |
| 7. Bring it back | `mcp:effectcraft` | no | yes | a to-do for a place with EffectCraft |

`mcp:effectcraft` is the MCP or `effectcraft-cli` alone (step lists, recipes and templates do the
same); footage from the media library also needs the library on that computer. Installing it
downloads a release: ask first. The checks use ffmpeg. Nothing here costs money.

## Feedback log

This log is shared and changes only when the skill is updated, never in a session. New lessons go in
your notes, outside the skill. Read them with this log before planning:

```bash
mm notes add use-effectcraft "<what the user said> → <the rule>"   # a new lesson, dated for you
mm notes use-effectcraft                                           # your notes for this skill
```

- 2026-12-30 · first tried (tests, not productions) on effectcraft-cli 0.27.0, through the MCP
  server and the command line: file access with and without roots, a lower third with alpha in
  ProRes 4444, WebM and PNGs, its template rendered twice with other values, a headline over a
  library clip with a voice, a logo sting with expressions and its Lottie out and back in, a 3D
  camera move, Glow against the Outer Glow style, the live app attached for screenshots, and the
  three recipes. What they showed is sections 2 to 5 and `reference/`. No command crashed or hung.
- 2026-12-30 · a fresh session following only this skill made a lower third with alpha and a
  template; what it had to guess is now written in: footage for previews (never a made-up name over
  a real person; finding a wide clip), item ids shared with layers, starting a layer later
  (`time.set` + `moveInToTime`), 2D `value` in expressions, broken expressions caught after every
  recipe build (`expr.errors`), `--expect-clear-ends` and `--crop` in `check_render.mjs` (and a
  still reported as one), eased keys and `ease()` outros in the lower third, separate bar and accent
  colours, nesting a comp for a preview over footage (a recipe of its own), a text colour as a
  template control (Color Overlay), `transform/anchor`, `replay`'s start line, the template's
  next-render line with the CLI's full path, brand kits and what to do without one, looking while
  building on the command line, times snapping to frames, and the harmless cleanup warning.
