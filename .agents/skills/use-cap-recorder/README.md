---
description: Record a demo, a tutorial or a bug repro with Cap, the open-source screen recorder, on a Mac, Windows or Linux. Claude checks Cap is ready, plans the take with you, records one window or a screen, checks it and exports the video, and shares it to your Cap library only when you say so.
tags: screen recording, demo, tutorial, walkthrough, bug repro, cap, windows, mac, linux
headshot: headshot.jpg
nature: shared-use
type: mcp-use
---

# Use Cap Recorder

Record your screen or one window with [Cap](https://cap.so) for a product demo, a tutorial or a bug
repro, on a Mac, Windows or Linux. You get the take as a Cap project you can edit, and an MP4 (or GIF or
MOV) in your MediaMake workspace. When you want to share it, you also get a Cap link with a transcript
and an AI summary.

## How to use

1. Copy the install prompt and paste it into Claude. It sets up the Cap MCP and the `cap` command, which
   comes with the free Cap Desktop app.
2. On a Mac, turn on **Screen Recording** for Cap and for the app Claude runs in (System Settings ›
   Privacy & Security › Screen & System Audio Recording), then quit and reopen it.
3. Say to Claude: **record a demo of** your app or site with Cap (or **record a bug repro**, **record
   this window**).
4. Agree the steps, the window and the sound it plans. When it says "recording", do the steps yourself,
   or let Claude do them.
5. Look at the exported video. Say **share it** to get a Cap link, or open the take in Cap Desktop to
   edit it by hand.

Nothing records until you say yes, nothing is uploaded until you say yes, and every take is kept: a new
take gets a new name.

## What it uses

- [[mcp/cap]] (required): records, exports, takes stills and uploads, through the `cap` command and its
  local MCP server. Recording and export are free; links, transcripts and AI summaries follow your Cap plan.
- [[use-mac-recorder]]: on a Mac, the recorder to use instead when the edit should zoom on every click.
  Cap's command line doesn't log the cursor or clicks.

## What the skill outputs

The take, in `out/recordings/<name>/` of your MediaMake workspace:

- a `.cap` project, with the screen, camera and audio kept apart for an edit
- the video exported from it, as MP4, GIF or MOV, plus each track as its own file when you ask for them
- stills of the window when you ask for them

When you share it, you also get the Cap link, and its transcript and summary saved as text.
