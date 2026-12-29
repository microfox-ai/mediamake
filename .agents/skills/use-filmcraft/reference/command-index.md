# I want to … → the command

All of these were listed on filmcraft-cli 0.21.1. Ones marked ✓ were run and checked. Parameters in
full: `filmcraft-cli describe <id>`, or MCP `command_list {filter:"<id>"}`. Run one over MCP as
`command_run {id, params}`, from the shell as `filmcraft-cli [--project p] exec <id> '<json>'`. Time
is ticks (254 016 000 000 a second), or `{"seconds": n}` / `{"frame": n}` / `{"timecode": "…"}`.

## Projects and media

| I want to … | Command |
|---|---|
| start an empty project (a new headless session has none) | ✓ `file.newProject {name}` |
| a sequence at a size and rate | ✓ `file.newSequence {name, width, height, fps, video, audio, sampleRate}` → `{sequence}` |
| a sequence that matches a clip | `file.newSequenceFromClip` |
| change the active sequence's size, fps or name | `sequence.settings {width, height, fps, name, …}` (`{}` reads them) |
| switch to another sequence | `sequence.open` |
| import files | ✓ MCP `media_import {paths, bin?}` → `{items, errors}`; command `file.import {paths}`; CLI `import <file>…` |
| import an image sequence | `file.importImageSequence`, or `media_import {image_sequence:true}` |
| what is in the project | ✓ `project_inspect`, `doc_inspect`; CLI `inspect project` |
| a bin | `file.newBin`, `project.moveToBin` |
| a colour matte, black video, bars, an adjustment layer | `file.newColorMatte`, `file.newBlackVideo`, `file.newBarsAndTone`, `file.newAdjustmentLayer` |
| find missing files | ✓ `media.findMissing` → `{missing:[{item, path, …}]}` |
| point an item at another file | ✓ `media.relink {item, path, force?}` (another file name needs `force:true`); `media.autoRelink` |
| proxies | `media.createProxies`, `media.toggleProxies` |
| media info | CLI `probe <file>` |
| save | ✓ `file.saveAs {path}` → `{bytes, path}`; CLI `--save` / `--save-as <new>` |
| open | ✓ `mcp --project <p>`, CLI `--project <p>`; `file.open` |

## Placing and cutting

| I want to … | Command |
|---|---|
| put a clip on the timeline at a time | ✓ `timeline.place {item, track:"V1", seconds, insert:false, sourceIn:{seconds}, duration:{seconds}, audio:false}` → `{clips}` |
| several clips back to back | ✓ `timeline.place {items:[…], track, seconds}` → `{clips, placed}` |
| a sequence inside another (nest) | ✓ `timeline.place {item:<sequence id>, …}`; `clip.nest {name}` nests the selection |
| scale to cover the frame / to fit it | ✓ `clip.fillFrame {clips}` / ✓ `clip.fitToFrame {clips}` → the new scale of each |
| move clips | `timeline.move {moves:[{clip, track, time}], insert}` |
| trim an edge | `timeline.trim {clip, edge:"in"\|"out", mode:"regular"\|"ripple", delta \| deltaFrames}` |
| roll, slip, slide | `timeline.roll {left, right, deltaFrames}`, `timeline.slip {clip, deltaFrames}`, `timeline.slide {clip, deltaFrames}` |
| cut at a time | `timeline.razor {time, track?, clip?}` (✓ an unknown track is refused by name) |
| delete, with or without closing the gap | `timeline.delete {clips, ripple}`, `edit.rippleDelete {clips}` |
| close a gap | `sequence.closeGap {track, time}` |
| change speed, reverse | ✓ `clip.speedDuration {clips, speed:<percent>, reverse, ripple, maintainPitch, interpolation}` (returns null) |
| freeze a frame | `clip.frameHold {clips, time}` |
| split a long clip at its shot changes | `clip.sceneEditDetection {clips, sensitivity, applyCuts, generateMarkers, wait}` |
| select clips | `timeline.select {clips, add}` |
| more tracks | `sequence.addTracks {video, audio}` |
| undo / redo | ✓ `edit.undo` → `{undone:"<what>"}`, ✓ `edit.redo` |
| read the timeline | ✓ `sequence_inspect`; one stretch: `sequence.inspect {from, to}` |

## Transitions, effects, colour

| I want to … | Command |
|---|---|
| a dissolve on a cut | ✓ `sequence.applyVideoTransition {clip, effect:"Cross Dissolve", frames, edge:"out", align:"center"}` |
| fade in from / out to black | ✓ same with `"Dip to Black"`, `edge:"in", align:"start"` / `edge:"out", align:"end"` |
| change or remove a transition | `sequence.setTransition {transition, frames, align}`, `sequence.removeTransition {transitions}` |
| list effects and transitions | ✓ `effects.list {kind:"Video"\|"Audio"\|"VideoTransition"\|"AudioTransition"}` |
| add an effect | ✓ `effects.apply {clips, effect:"Gaussian Blur"}` → `{applied:[{clip, effect, index}]}` |
| set a parameter, animate it | ✓ `effects.setParam {clip, effect:<index or "motion">, param, value, time?, keyframe?, interp?}` |
| remove an effect | `effects.remove {clip, index}` |
| a colour look | ✓ `lumetri.presets` (18 looks), ✓ `lumetri.applyPreset {name, clips}` |
| exposure, contrast, saturation, curves, wheels, vignette | ✓ `effects.setParam` on the clip's `lumetri` effect (`exposure`, `saturation`, `vignette_on`, `vignette_amount`, …) |
| a LUT | `lut.import {path}`, `lut.list`, `lumetri.setLook {clip, lut \| path}`, `lumetri.setInputLut` |
| export the grade as a .cube | `lumetri.exportCube {clip, path, size}` |
| match one shot's colour to another | `lumetri.applyMatch {clip, referenceTime}` |
| reframe for another aspect | `effects.apply {effect:"Auto Reframe"}` (`preset`, `aspect`, `offset`, `zoom`), or nest + fill / fit (✓ `effects-color.md`) |
| a mask | `masks.add`, `masks.set`, `masks.track` |

## Sound

| I want to … | Command |
|---|---|
| clip gain | ✓ `clip.audioGain {clips, mode:"set"\|"adjust"\|"normalizeMax"\|"normalizeAll", db}` |
| fades | ✓ `sequence.applyAudioTransition {clip, effect:"Constant Power", frames, edge, align}` |
| say what a clip is | ✓ `essentialSound.setType {clips, type:"dialogue"\|"music"\|"sfx"\|"ambience"}` |
| duck music under voice | ✓ `essentialSound.set {clips:[music], key:"ducking.reduceDb", value}`, ✓ `essentialSound.generateDucking {clips:[music]}` |
| match loudness between clips | `essentialSound.autoMatch {clips, target}` |
| clean up dialogue | `essentialSound.set {key:"repair.noise.on", value:true}`, `essentialSound.applyPreset` |
| a track's level, pan, mute | `mixer.setStrip {strip:"A1", volumeDb, pan, muted}` |
| an audio effect on a track | `mixer.addInsert {strip, effect}` |
| the whole export at a loudness | ✓ `file.exportMedia {…, loudnessLufs:-14}` |

## Words on screen

| I want to … | Command |
|---|---|
| a text layer | ✓ `graphics.newText {text, position:[x,y], box?, size, font, fontStyle, seconds, track:<index>, time}` → `{clip, layer}` |
| style it | ✓ `graphics.set {clip, props:{align, fill_color, stroke, shadow, background, size, position, scale, opacity, …}}` (returns null) |
| a shape | `graphics.newShape {shape, position, size}` |
| a template (lower third, title, credits, callout, ticker) | ✓ `graphics.template.list`, ✓ `graphics.template.apply {template, values, time, track}`, `graphics.template.set` |
| a caption track | ✓ `captions.newTrack {format:"Subtitle", name, language}` |
| a caption | ✓ `captions.add {track:"C1", text, seconds, durationSeconds}` |
| captions from a file | ✓ `captions.import {path, name, language}` (SRT, VTT, …) |
| caption style | ✓ `captions.setStyle {track, font, fontStyle, size, color, background, backgroundColor, align, anchor, margin, outline}` |
| captions to a file | ✓ `captions.export {path, format?, track}` (srt, vtt, scc, mcc, stl, ttml, dfxp) |
| captions from speech | `transcript.generate {items, model, language}` then `transcript.createCaptions` (a model download first) |
| a narration from text | `tts.create {text, voice, pace, time, track}` (a voice download first) |

## Markers

| I want to … | Command |
|---|---|
| a marker | ✓ `markers.add {target:"program", time \| seconds, name, comment, color, durationFrames}` |
| a chapter marker | `markers.addChapter` |
| in and out points | `markers.markIn`, `markers.markOut`, `markers.clearInOut` |
| all markers to a CSV | ✓ `markers.exportCsv {path}` |

## Getting things out

| I want to … | Command |
|---|---|
| export the sequence | ✓ `file.exportMedia {path, format \| preset, bitrateMode, crf, bitrateKbps, width, height, range, startSeconds, endSeconds, loudnessLufs, burnCaptions, captionSidecar, hardwareEncoding, wait}`; CLI ✓ `export <out> […]` |
| the presets | ✓ `export.presets.list`, ✓ `export.presets.get {name}` (its `settings` keys), CLI `export --list-presets` |
| what an export will be | ✓ `export.resolve {…}` (size, fps, bitrate, frames) |
| follow an export / stop it | ✓ `jobs.list`, `jobs.cancel` |
| queue several | ✓ CLI `export … --queue`; `export.queue.add`, `export.queue.start` |
| one frame | ✓ CLI `render --seconds S --out f.png`, ✓ `file.exportFrame {path, format, time}`, ✓ MCP `render_frame {seconds, max_side}` |
| the audio alone | ✓ CLI `export mix.wav` / `.mp3` / `.flac` / `.aac` (from the extension) |
| a GIF, a PNG sequence, ProRes | ✓ `export x.gif --preset "Animated GIF 640×360"`, ✓ `export seq/f.png`, ✓ `--preset "Apple ProRes 422 Proxy"` |
| hand the cut to another editor | ✓ `file.exportInterchange {format:"edl"\|"xml"\|"fcpxml"\|"otio"\|"aaf"\|"omf", path}` → `report` |
