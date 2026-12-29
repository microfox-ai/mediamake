# Rendering, formats and files

## File access: what a session can read and write

The thing that stops most first runs. Every MCP session without a window is confined:

| Server started as | Reads | Writes | Scripts |
|---|---|---|---|
| `effectcraft-cli mcp --headless` (no roots) | nothing | nothing: every save, import and render is refused | refused |
| `mcp --headless --automation-read-root A --automation-write-root B` | under A or B | under B | refused |
| plain `mcp` on a computer where no EffectCraft window is reachable | as `--headless` | as `--headless` | refused |
| plain `mcp` with roots | as above, but only one write root (two: exit 2, "several need --headless") | | refused |
| the app's own window (Launcher switch on, or `--bridge` to `effectcraft --control <port>`) | the app's own access (`unrestricted: true`) | the app's | allowed |
| `effectcraft-cli <command>` (not `mcp`) | anywhere the user can | anywhere | `script --eval` / `script F.jsx` run |

- `agent_folders` (MCP) says what applies: `read_folder`, `write_folder` (shown with a `\\?\`
  prefix on Windows), or `unrestricted`. Call it first; a refusal names the roots in force.
- Read roots repeat; a write root also allows reading. Paths in params must be absolute, inside
  a root, with no `..`.
- Footage outside the read roots shows as missing in a confined session, and rendering such an
  item is refused ("Footage cannot be read: … is outside the automation read roots"). The CLI and
  MCP render with `allowMissing: false` by default: fix or relink first (`footage.check {wait: true}`,
  `file.relinkFootage {folder}`); `--allow-missing` renders anyway.
- For MediaMake: the media library as a read root, the workspace as the write root. Never a whole
  home folder as a write root.
- `--autosave` (headless only) keeps unsaved work in the app's auto-save folder; still save to a
  path of your own.

## Render queue

```json
{"command":"renderQueue.add","params":{"comp":"Lower Third","format":"prores","proresProfile":"4444","channels":"rgba","output":"<folder>/lt-4444.mov"}}
{"command":"renderQueue.add","params":{"comp":"Lower Third","format":"h264","output":"<folder>/lt.mp4","resolution":"half"}}
{"command":"renderQueue.render","params":{"wait":true}}
```

Then `renderQueue.list` (or the render's own answer) gives each item's `status` and `last_output`.
"Done" is the app's word; the file is checked by measuring it (`reference/checking.md`).
`renderQueue.preflight`, in the docs on EffectCraft's main branch, is not in 0.27.0.

From the command line, no queue needed:
`effectcraft-cli render <project> --comp <name> --out <file> --format <f> [--channels rgba]
[--prores 4444] [--resolution half] [--start S --end S] [--progress]`; one frame:
`effectcraft-cli render-frame <project> --comp <name> --time S [--max-side 640] --out F.png
[--transparent]`. A relative `--out` is relative to the working folder.

## Formats

| Deliverable | Format | Notes |
|---|---|---|
| A video to watch or post | `h264` (`.mp4`) | 8-bit 4:2:0, no alpha; AAC audio when the comp has sound. 720p unless asked for more |
| An overlay for an editor (FilmCraft, Premiere, Resolve) | `prores` + `proresProfile: "4444"` + `channels: "rgba"` (`.mov`) | real alpha, 12-bit (`yuva444p12le`); large files |
| An overlay for Remotion or the web | `webm` + `channels: "rgba"` | VP9 with alpha (`alpha_mode=1`); lossy alpha: "clear" frames read a touch above 0 |
| Frames for compositing | `png` + `channels: "rgba"` | one RGBA PNG a frame; give the output a frame-number pattern, `<folder>/name_[#####].png` |
| A GIF | `gif` | use `resolution: "half"` or smaller |
| For apps and sites, scalable | Lottie: `file.exportLottie {comp, path: …json\|.lottie}` | shapes, text, keys only: read its `warnings` |
| Others | `hevc`, `av1`, `uncompressed`, `jpeg`/`tiff`/`exr`/`tga` sequences, `wav`, `aiff` | `effectcraft-cli render` lists the options |

Speed on a CPU, 0.27.0: a 3 s 720p H.264 in 0.25 s; four outputs of a 5 s 720p lower third
(ProRes 4444, WebM, 150 PNGs, H.264) in about 6 s. Rendering is rarely the slow part.

## Lottie

- `file.exportLottie {comp, path, includeExpressions?, textAsShapes?}` → `{bytes, path, warnings}`.
  Warnings proven: layer styles not exported; Glow and most effects skipped; cameras and lights
  turned into hidden nulls; text baked when `textAsShapes`; expressions left out without
  `includeExpressions`. Plan a Lottie piece from shapes, text and keys.
- `file.importLottie {path}` → `{comp, items, warnings}`: a new comp in the open project. Compare it
  with the original at its key moments with `render_preview` before trusting it.

## Projects and files

- `.ecproj` is the editable project: save it beside the outputs, in the job's folder. Never write a
  new build over a project the user may have opened: save as a new file.
- A project names its footage by path. `file.collectFiles {folder}` copies a project and its
  footage into one folder (to hand over or move); footage read from the media library stays there
  otherwise.
- After each render the CLI leaves empty `.effectcraft-cleanup-*` folders in the output folder
  (on Windows it also warns "Could not retire … Access is denied"). The warning is harmless and
  the folders are empty: `scripts/recipe.mjs` says so and removes them; after a render of your
  own, delete them.
- Saving a project in place (`--save`, `set … --save`) leaves an empty `.<name>.ecproj.lock` beside
  it; nothing holds it once the command ends. Leave it while the project is in use; delete it with
  the project.
- A headless CLI command opens the demo project when given none: pass the project, or `--empty`.
- `effectcraft-cli run --commands <file>` takes a JSON array or JSON lines and no comments. A run
  that fails at a step saves nothing.
- `effectcraft-cli replay <file>` runs a list step by step and reports each (`ok` or the error),
  skipping `#` lines: the way to find which step of a long list fails. It takes no `--empty` or
  `--project` (with either it stops: "replay runs headless from the script's start line"): make
  the first line `{"start":"new"}` (or `"demo"`, or `{"project":"<path>"}` for a list that builds
  on a project). It saves nothing, `--save-as` included.
