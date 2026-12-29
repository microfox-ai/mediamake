# Titles, graphics templates, captions

## A text layer

```text
graphics.newText {"text":"MORNING PRAYER","position":[360,300],"size":72,"font":"Inter","fontStyle":"Bold",
                  "seconds":3.5,"track":1,"time":0}                           → {"clip":29,"layer":…}
graphics.set     {"clip":29,"props":{"align":"center","fill_color":"#ffffff","shadow":true}}   → null
```

- `track` is a **0-based video track index** (1 = V2), not `"V2"`. `time` is ticks.
- `position` is in sequence pixels. For point text it is the alignment point on the first baseline, so
  with `align:"center"` the x is the frame's middle. `box:[w, h]` makes paragraph text wrapped in a box,
  with `position` as its top-left corner.
- `graphics.set` props: `font`, `font_style`, `size`, `align`, `tracking`, `leading`, `fill_color`,
  `stroke`, `stroke_width`, `background`, `shadow`, `position`, `scale`, `rotation`, `opacity`. With a
  `time` and `keyframe:true` they animate (a title that scales up, a fade). `time` and `keyframe` sit
  beside `props`, not inside it, and `time` is the timeline's. `layer` picks one layer of a graphic with
  several.

A title that fades in over 0.7 s from 0.5 s and out by 3.3 s (each call answers the key count):

```text
graphics.set {"clip":23,"props":{"opacity":0},  "time":127008000000,"keyframe":true}   # 0.5 s
graphics.set {"clip":23,"props":{"opacity":100},"time":304819200000,"keyframe":true}   # 1.2 s
graphics.set {"clip":23,"props":{"opacity":100},"time":660441600000,"keyframe":true}   # 2.6 s
graphics.set {"clip":23,"props":{"opacity":0},  "time":838252800000,"keyframe":true}   # 3.3 s
```

`build_cut.mjs` writes these from the title's `at`, `seconds`, `fadeIn` and `fadeOut`. Found: half faded
at 0.8 s and 3.0 s, fully on at 1.9 s, gone at 3.4 s.
- `graphics.newShape {shape:"rectangle", position, size}` adds a box or a band (add it to a text's graphic
  with `clip`), for a bar behind words.
- Size for the frame: about 1/10 of the frame's width for a title (72 px in a 720-wide frame) and keep
  it inside the platform's safe area. On a vertical short the bottom fifth and the right edge sit under
  the app's buttons.

Found: the title showed for its 3.5 s, centred, white with a shadow, and was the same in the export.

## Templates

`graphics.template.list` gives 8 built-in templates and their controls:

| Template | Controls |
|---|---|
| Lower Third – Slab | Name, Role, Slab Color, Accent Color, Name Color, Show Role, Font |
| Lower Third – Rule | Name, Role, Rule Color, Font, Name Size |
| Title – Centered | Title, Subtitle, Title Size, Title Color, Accent Color, Font |
| Title – Boxed | Title, Text Color, Box Color, Box Opacity, Position |
| End Credits – Roll | Heading, Credits, Font, Text Color |
| Callout – Pointer | Label, Color, Pointer Color, Position |
| Callout – Tag | Text, Tag Color, Dot Color, Show Dot |
| Ticker – Crawl | Text, Text Color, Bar Color |

```text
graphics.template.apply {"template":"Lower Third – Slab","values":{"Name":"…","Role":"…","Slab Color":"#7a1f2b"},
                         "time":254016000000,"track":1}          → {"clip":…, "controls":[…]}
graphics.template.set   {"clip":…, "values":{"Name":"…"}}
```

- The names use an en dash (`–`). The id works too (`builtin:lower-third-rule`).
- Templates are designed on a **1920×1080 canvas** and last 6 s. In a 1080-wide or vertical frame they come
  out small: raise the size control (`Name Size`, `Title Size`) or scale the clip
  (`effects.setParam {effect:"motion", param:"scale"}`), and look at a frame.
- `graphics.template.install` adds a template file, and `file.exportGraphicsTemplate` saves a graphic as one.

Found: Lower Third – Slab and Lower Third – Rule both drew with the values given, the rule matching the
name's width. In a 720×1280 frame the Rule's name was legible but small.

## Captions

```text
captions.newTrack {"format":"Subtitle","name":"English","language":"en"}
captions.add      {"track":"C1","text":"Every morning begins with light","seconds":0.5,"durationSeconds":3}
captions.setStyle {"track":"C1","font":"Inter","fontStyle":"Bold","size":44,"color":"#ffffff",
                   "background":true,"backgroundColor":"#000000aa","align":"center","anchor":"bottom","margin":0.12}
captions.export   {"path":"<abs path>/captions.srt","track":"C1"}
```

- From a file: `captions.import {path, name, language}` (SRT, VTT and the broadcast formats) makes a
  track with all of it. Found: an SRT of 3 cues came back with the same times.
- `captions.list` gives each caption's id, in, out and text. `captions.setText`, `captions.setTimes`,
  `captions.split`, `captions.merge`, `captions.delete` edit them.
- Style: `size` in pixels, about 1/29 of the frame's height reads well on a phone. `margin` is a fraction of
  the frame's height from the anchor edge. `outline`/`outlineColor` instead of a box for a cleaner look.
  `captions.setStyle` returns `null`.
- Out: `captions.export` writes srt, vtt, scc, mcc, stl, ttml or dfxp (from the extension).
- With the export: `burnCaptions:true` draws them into the picture, `captionSidecar:"srt"` (or `"vtt"`)
  writes a file of the same name beside the video. Platforms that take a caption file (YouTube) get the
  sidecar, and Shorts and reels usually get them burned.
- From speech: `transcript.generate` then `transcript.createCaptions` (a Whisper download first), or a
  transcript from `mm transcribe` imported as SRT.

Found: three captions burned in looked the same as `render_frame`'s preview, white bold on a dark box at
the bottom, and the sidecar SRT had the right times.

## Checking words on screen

Render a frame in the middle of every title, lower third and caption (`render_frame {seconds,
max_side:640}`) and read it: spelling, nothing cut off at the edges, nothing under the platform's buttons,
enough contrast on the brightest shot behind it. After the export, look at the same moments in it
(`check_render.mjs --frames …`).
