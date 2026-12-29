# Export and files

## Export settings

```text
file.exportMedia {"path":"<abs path>/cut review v1.mp4","format":"h264","bitrateMode":"crf","crf":26,
                  "range":"entire","loudnessLufs":-14,"burnCaptions":true,"captionSidecar":"srt","wait":true}
```

| Setting | Values | Notes |
|---|---|---|
| `format` | h264, hevc, prores, dnxhr, apv, mjpeg, mxf-op1a, mxf-opatom, png, tiff, bmp, jpg, tga, dpx, exr, gif, wav, aiff, aac, mp3, flac | the CLI guesses it from the extension |
| `preset` | a name from `export.presets.list` | 45 built-in: YouTube, Shorts, TikTok, Instagram Reels, Social Vertical, ProRes and DNxHR masters, image sequences, an animated GIF, WAV/AIFF/AAC/MP3/FLAC |
| `bitrateMode` | `crf`, `cbr`, `vbr1Pass`, `vbr2Pass` | **the H.264 default is about 20 Mbps at 720×1280**: always set one |
| `crf` | 0–51, default 23 | depends on the footage: at 23, 4.2–4.7 Mbps on 720×1280 shorts and 1.7 Mbps on a 1280×720 blurred-fill cut; at 26, 3.4 Mbps on a 1280×720 teaser and 5.0–5.5 Mbps on 720×1280 shorts with water or burned captions |
| `bitrateKbps` | a number | with cbr or vbr |
| `width`, `height`, `fps` | | override the sequence's frame |
| `scale` | 0–1 | renders smaller: shrinks the file only when no fixed preset size is in force |
| `hardwareEncoding` | `off`, `auto` | `auto` uses NVENC (and others) with cbr or vbr; with crf it falls back to software and says so |
| `loudnessLufs` | e.g. −14 | normalises the whole export (in `--settings`: `effects.loudness {enabled, target_lufs, true_peak_dbtp}`; a −1 dBTP ceiling measured −0.9 after AAC) |
| `burnCaptions`, `captionSidecar` | true / `"srt"`, `"vtt"` | |
| `range` | `entire`, `inOut`, `workArea`, `custom` | `custom` with `startSeconds`, `endSeconds` |
| `audio` | false | picture only |
| `wait` | true | without it you get a job to poll |

`export.resolve {…}` answers what an export will be (frame, fps, bitrates, frames) without writing it.
`export.presets.get {name}` shows a preset's full settings: those keys are what `--settings` takes
(`frameSize`, `bitrateKbps`, `maxBitrateKbps`, `bitrateMode`, `crf`, `hardwareEncoding`, `audio`,
`effects.loudness`, `metadata`, …). An unknown key is refused with the name of the command to look it up.

**A preset at another size**: `--preset "Social Vertical 1080×1920" --settings '{"frameSize":[720,1280],
"bitrateKbps":6000,"maxBitrateKbps":8000}'`. Found: `--scale 0.6667` on that preset still wrote 1080×1920
at 12 Mbps, and `width`/`height` on `file.exportMedia` changed the size but kept 12.5 Mbps.

## From the shell

```text
filmcraft-cli --project cut.fcproj export "cut review v1.mp4" --settings '{"bitrateMode":"crf","crf":26}'
filmcraft-cli --project cut.fcproj export review.mp4 --start 4 --end 14 --settings '{"bitrateMode":"crf","crf":26}'
filmcraft-cli --project cut.fcproj export cut.wav                       # the sound alone
filmcraft-cli --project cut.fcproj export teaser.gif --preset "Animated GIF 640×360" --start 4 --end 7
filmcraft-cli --project cut.fcproj export stills/f.png --start 8 --end 9 --scale 0.25   # f000.png …
filmcraft-cli --project cut.fcproj render --seconds 6 --out still.png --scale 0.5
filmcraft-cli --project cut.fcproj export next.mp4 --queue                # through the export queue
filmcraft-cli export --list-presets [words]
```

`export` waits, prints the result as JSON on stdout and a line on stderr, and exits 0, or 1 when it drew
offline media or failed (2 for a usage error). `--allow-offline` accepts placeholders.

Found on 0.21.1, measured: a 19.5 s 720×1280 cut exported in 7.5 s (software) or 6.6 s (NVENC); `--start 4
--end 8` gave 4.01 s; WAV and MP3 came out 48 kHz stereo (MP3 at 320 kbps); the GIF 640×360 at 15 fps,
the vertical picture letterboxed in it; a PNG run numbered from 000; ProRes Proxy with 24-bit PCM.

## Jobs

`file.exportMedia` without `wait` answers `{job, path, poll:"jobs.list", cancel:"jobs.cancel"}`. Poll
`jobs.list` for `progress`, `etaSeconds`, `finished` and `result` (bytes, encoder, frames, render_fps,
seconds), and keep working meanwhile. Each result also carries `offlineMedia` and `warnings`. Read both.

## Stills

- `render_frame {seconds, max_side}` over MCP: a PNG inline, for looking. It leaves the playhead alone.
- `render --seconds S --out f.png [--scale]` on the CLI, or `file.exportFrame {path, format:"jpeg"|"png",
  time}`: a file at the sequence's size (a thumbnail's source, a poster frame).

## Interchange: handing the cut to another editor

`file.exportInterchange {format, path}` with `edl`, `xml` (FCP 7, for Premiere and Resolve), `fcpxml`
(Final Cut), `otio`, `aaf` or `omf`. It answers a `report` of what could not be carried. Found:

| Format | Lost |
|---|---|
| EDL | everything but V1, dissolves only (a dip becomes a dissolve with a comment), no colour; SOURCE FILE paths are relative |
| FCP 7 XML | Lumetri curves; graphics written without media |
| FCPXML | transitions off V1; Lumetri kept only as a FilmCraft-specific filter |
| OTIO | graphics as missing media |

Tell the user what the report says before they rely on it: titles and grades usually have to be rebuilt
on the other side.

## Project files

- `.fcproj` is small (35–40 KB for a 20 s cut with captions) and points at media where it lies. It copies
  nothing. Keep media where it is, or bring library media into the job folder (`mm media use`), so a moved
  file does not break the project.
- Save under a new name for every round (`file.saveAs {path}`, CLI `--save-as`). `--save` overwrites the
  file it opened.
- A missing file: `media.findMissing` lists it, the export draws a red "MEDIA NOT FOUND" card in its
  place, and the CLI exits 1. `media.relink {item, path}` fixes it. A file with a different name needs
  `force:true`. `media.autoRelink` searches.
- Found: a project saved, reopened over MCP and inspected matched what was built (clips, transitions,
  markers, ducking keys).
- The app keeps auto-saves and a recovery journal (`file.listAutoSaves`, `file.recover`). Start the app
  with `--no-recover` to skip the question.

## Disk and size

An export at 20 Mbps fills a disk fast. **One rule for quality**: a review export is 720p or less at CRF 26
(3.4–5.5 Mbps measured, 6–12 MB for 15–20 s), the master is made to the user's spec or the platform's
preset, once, after sign-off. Remove test exports once their numbers are read, but never an earlier version the
user has seen.
