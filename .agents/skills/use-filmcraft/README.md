---
description: Edit video in FilmCraft, the free open-source timeline editor, by asking Claude. Cut clips together, add transitions, a colour look, titles, captions and a music bed that ducks under the voice, make a 16:9 version of a vertical cut, export at the size, bitrate and loudness you need, and open the project in FilmCraft to finish it by hand.
tags: video editing, filmcraft, timeline, rough cut, shorts, captions, subtitles, color grading, transitions, lower thirds, export, edl, xml, otio, mcp
headshot: headshot.jpg
nature: shared-use
type: mcp-use
source: https://github.com/storytold/filmcraft/blob/main/docs/agents.md
credit: Storyteller (ArtCraft)
license: MIT OR Apache-2.0
---

# Use FilmCraft

Claude edits video in FilmCraft for you, with no window open. It puts your clips on a timeline and adds
transitions, a look, titles, captions, music and markers. Then it exports the cut and measures the file
before you watch it. When you want to take over, it opens the same project in the FilmCraft app.

Based on [storytold/filmcraft](https://github.com/storytold/filmcraft/blob/main/docs/agents.md), by Storyteller (ArtCraft) (MIT OR Apache-2.0).

## How to use

1. Say what to cut and what it is for: "cut these five clips into a 20 second vertical short, warm look,
   a title at the start, this song under it", or "edit this in FilmCraft".
2. Claude finds the footage (your media library first), builds the project and exports a short review
   at 720p or less. It tells you what it measured: length, size, bitrate, loudness. Then it asks you to
   watch.
3. Ask for changes in plain words ("a slower dissolve", "the music 3 dB down", "captions bigger", "a
   16:9 version"). Every round is a new file, so earlier ones stay.
4. Say "open it in FilmCraft" to finish by hand. When you're done, Claude reads your changes back and
   exports the master you approve.

## What it uses

- [[mcp/filmcraft]] (required): FilmCraft's own MCP server (`filmcraft-cli mcp`). It builds, changes, inspects and
  exports projects headless, and reaches the open app for screenshots. The command line alone does the
  same when the MCP isn't added.
- The FilmCraft app (optional): where you edit the project by hand. It comes with the MCP's install.
- [[use-soundcraft]] (optional): when the music needs a real mix or master before it goes under the
  picture. Without it, the music goes in as it is, with gain, fades and ducking.
- [[revise-video]] (optional): when you review the cut with comments in MediaMake's Video Revision
  screen. Without it, you tell Claude what to change in the chat.

## What the skill outputs

- A FilmCraft project (`.fcproj`) in the job's folder, a new one for each round. It opens in the app
  with every clip, transition, look, title, caption and marker editable.
- Exports in the workspace's `out/<job>/`: H.264 MP4 (for example a 720×1280 short at 4–5 Mbps
  and −14 LUFS, with captions burned in and an SRT beside it). Also ProRes, a GIF, stills, a
  PNG sequence, the mix as WAV or MP3, and captions as SRT or VTT.
- For another editor: an EDL, FCP XML, FCPXML or OTIO, with a note of what each one can't carry.
- A check of each export: its streams, length, size, bitrate, loudness and true peak, any black, frozen
  or silent stretch, and a contact sheet of the whole cut.

![A 9:16 short built from four library clips: a title, captions from an SRT, a look and a music bed, checked frame by frame](examples/contact-sheet.jpg)

![The 16:9 version of a vertical cut: the picture fitted in the middle over its own blurred, darkened fill](examples/wide-from-vertical.jpg)
