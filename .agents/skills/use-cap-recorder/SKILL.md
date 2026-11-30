---
name: use-cap-recorder
description: Record the screen or one window with Cap (cap.so), the open-source screen recorder, through its `cap` command and local MCP server (`cap mcp serve`), for product demos, tutorials, walkthroughs and bug repros on a Mac, Windows or Linux. The skill checks that Cap is ready, plans the take with the user, records (Studio for an edit, Instant for a quick share) with camera, microphone and system audio when asked, checks the take, exports MP4, GIF or MOV into the MediaMake workspace, and, only on the user's yes, uploads it to their Cap library for a shareable link and reads back its transcript and AI summary. Use when the user says "record with Cap", "Cap recording", "cap recorder", "record my screen on Windows", "make a Cap of …", "share a Cap link", "get the transcript of this Cap", "/use-cap-recorder", or a skill needs screen footage on a computer without mac-recorder. Not for an auto-zoom edit driven by a click log (use-mac-recorder records the cursor and clicks; Cap's CLI does not), footage from the internet (use-yt-dlp) or a render of a Remotion project. New user feedback goes in your notes (mm notes add), never in this file.
metadata:
  version: 0.1.0
---

# use-cap-recorder

Cap is an open-source screen recorder (Cap Software, AGPL-3.0) with a command line built for agents. The
`cap` command ships inside Cap Desktop, so the two are always the same version. Every command takes
`--json`: stdout is the result, stderr is diagnostics, and `record` and `export` stream one JSON event a
line. `cap mcp serve` is the same surface as a local MCP server over stdio.

Recording, editing and export are free and stay on the computer. Uploads, shareable links, transcripts,
AI summaries and team features use the user's Cap account and follow their Cap plan.

**The contract is the installed CLI's, not this file's.** Flags and output fields change between Cap
releases: read `cap guide --json` once a session and `cap <command> --help` before a command you have not
run yet in it. Never guess a schema that the guide gives.

## 1. First: check the MCPs

| MCP | Need | Used for | Without it |
|---|---|---|---|
| `mcp/cap` | required | Recording, export, stills, uploads and the Cap library, through the `cap` command or its MCP tools | Nothing records with Cap; on a Mac, use-mac-recorder records instead |

- The `cap` command is what the MCP server runs, so it is the thing to check. `cap version --json`
  answers when it is installed; "command not found" means it is not.
- Missing: `mm items install mcp/cap --yes` (a computer signed in to MediaMake) shows the install. The
  command comes from Cap's own script (`curl -fsSL https://cap.so/install-cli.sh | sh`; on Windows
  `irm https://cap.so/install-cli.ps1 | iex`), or Cap Desktop › Settings › Command Line › Install CLI.
  Read the script before running it, and run it only on the user's yes: it installs Cap Desktop too when
  that is missing. Then open a new terminal.
- Cap's own `cap agents install --target claude --component all --dry-run --json` would add the MCP
  server and Cap's own `cap` skill to Claude Code. Show the dry run and add `--yes` only after the user
  agrees. Never install into every agent it finds. The MCP tools appear in the next session; the CLI
  works in this one, and everything below runs with the CLI alone.
- Recording, screenshots and local files are CLI-only, even with the MCP connected. The MCP is for the
  Cap library (reading Caps, comments, sharing): use whichever is loaded, and the CLI when in doubt.

## 2. Check that Cap is ready

```bash
cap doctor --json      # ok, captureReady and what is missing
cap targets --json     # screens and windows (id), cameras (deviceId), microphones (name)
```

- `captureReady` false on a Mac: tell the user to turn on Screen Recording for Cap and for the app Claude
  runs in (System Settings › Privacy & Security › Screen & System Audio Recording), then quit and reopen
  it. Camera and microphone ask for their own permission the first time.
- A cloud session has no screen, so nothing records there: this skill's recording steps wait for a
  computer (see Where it runs).
- Only for uploads and the Cap library: `cap auth status --json`. When it is not signed in, the user signs
  in with `cap auth login --json` (it opens the browser on this computer), or signs in to Cap Desktop,
  which the command reuses. Ask for the `creator` profile (the default) unless the task needs more. Never
  ask for a password, an API key or a token in the chat: those go in the user's own terminal.

## 3. Plan the take, before anything records

Write it in a few lines and agree it with the user:

- **What it shows and for whom**: the one thing a viewer should be able to do after watching.
- **The steps**, a few words each, in order. Three to eight make a good minute.
- **The target.** One window (`--window <id>`) beats a whole screen (`--screen <id>`): only that window
  is recorded, so no notifications, no Dock and no other apps. Size the window to the final frame first
  (16:9 for YouTube, 9:16 or 4:5 for a Short). A whole screen only when the demo moves between apps, with
  Do Not Disturb on.
- **The mode.** `--mode studio` (the default) keeps the screen, camera and audio as separate tracks in a
  `.cap` project for an edit (in Cap Desktop or exported); `--mode instant` is for a quick share link.
- **Sound and camera**: none unless asked. `--mic <name>` for a voice recorded live, `--system-audio` for
  the app's own sounds, `--camera <deviceId>` for a face in the corner. A voice-over is usually better made
  afterwards (ElevenLabs).
- **Clean it**: private tabs, other people's names, keys and tokens, notifications. Never record a password
  being typed: the user types those off camera.
- **Who performs**: the user, or Claude (a browser by code or computer use). Cap's CLI does not log the
  cursor or clicks, so when the edit should zoom on each click, use use-mac-recorder instead, on a Mac.
- **Length**: `--duration <seconds>` stops a take by itself; without it the take runs until it is stopped.

## 4. Record

Takes go in the workspace (`mm workspace` prints it): `out/recordings/<name>/`. A take never overwrites
another: a new take is a new name (`-2`, `-3`). Cap refuses a `--path` that already exists.

```bash
mkdir -p "<workspace>/out/recordings/<name>"
cap record start --window <id> --mode studio --path "<workspace>/out/recordings/<name>/<name>.cap" --detach --json
#   → {"type":"started","recordingId","pid","path"}
# … the steps are performed …
cap record stop --id <recordingId> --json
#   → {"type":"stopped","path","recordingMetaExists":true}
```

- Recording starts only after the user's yes, because it captures whatever is on the target.
- **The user performs**: say "recording: go ahead, tell me when you're done", then wait for their word.
  Don't poll. `cap record status` shows a running take from any terminal.
- **Claude performs**: start detached, do the steps, then stop. A fixed-length take can run in the
  foreground with `--duration` instead of `--detach`.
- A take is complete only when the stopped event has `recordingMetaExists: true`.
- Exit 3 (`lowStorage`): the drive was almost full. Cap stops by itself and saves what it captured, and
  it refuses to start at 512 MB free or less. Tell the user and free space (cleanup-out) before another take.
- Exit 4 (`captureFailed`): a Studio capture failed part way. What was captured is recovered and saved.
  Check it, then take it again under a new name.

## 5. Check the take before showing it

```bash
cap project validate "<take>.cap" --json
cap project inspect "<take>.cap" --json
```

- Then export it (below) and look at it: `ffprobe` for the duration and size, and two or three frames
  (`ffmpeg -ss <t> -i <video> -frames:v 1 <frame>.jpg`) read with the Read tool, at the start, the middle
  and the end.
- Something private showed: take it again rather than blur, unless the user says otherwise.

## 6. Export and hand it over

```bash
cap export "<take>.cap" --output "<workspace>/out/recordings/<name>/<name>.mp4" --json
```

- `--format mp4|gif|mov` is the container (not the output mode); `--tracks screen,camera,microphone,system-audio`
  (or `all`) writes each recorded track as its own file into the `--output` folder, for an edit in Remotion.
- `cap screenshot --window <id> --json` takes a still (`{path,width,height}`), for a thumbnail or a README.
- Give the paths and a one-click reveal (a `bash` block: `open -R "<video>"`). Copy a take into a project's
  `input/` with `cp -c` (a clone) for an edit, and deliver to a channel folder only what the user approved
  (`mm media deliver`).
- Cap Desktop opens a `.cap` project for an edit by hand (zoom, background, cuts). That is the user's.

## 7. Share it on the Cap library, only on the user's word

Uploading sends the video to Cap's servers and makes a link. Show exactly what would go (the file, its
title) and wait for a yes. Reads never need one.

```bash
cap upload "<video>.mp4" --name "<title>" --json         # → {"type":"uploaded","id","link"}
cap caps wait <id-or-url> --for all --json                # waits for processing Cap already started
cap caps context <id-or-url> --json                       # title, AI summary, chapters, transcript, comments
cap caps transcript <id-or-url> --format text --output "<folder>/transcript.txt" --json
```

- `cap caps wait` and every read only look. They never start paid processing. `cap caps process` does, so
  it needs the price and a yes first.
- Every change on the library (comments, sharing, moves, deletes, visibility) is a preview, then the
  user's yes, then `--yes` (or `confirmed: true` over the MCP).
- `PASSWORD_REQUIRED`: the user runs `cap caps unlock <id-or-url>` in their own terminal.
- A Cap's transcript is not MediaMake's timed words: a song's lyrics still come from `mm transcribe`.

## 8. For other skills

A take is a `.cap` project (`recording-meta.json` inside) and the files exported from it: the video, and
with `--tracks` its separate tracks. A skill that needs screen footage plans with §3, records with §4,
checks with §5 and names, in its own run sheet, the step that records as `mcp:cap` (a computer with a
screen, a person's yes).

## Where it runs

What each step needs, so it runs in the cloud or on a device (the words: render, key:<name>, mcp:<id>,
app:<name>, browser:<site>[/<account>], media:library; `nothing` for none). A cell holds only those
words, or yes or no: notes go under the table. "Without it" is what a place that lacks the need does
instead, or "a to-do …" when the step has to wait for one that has it.

| Step | Needs | A person's yes | Safe to repeat | Without it |
|---|---|---|---|---|
| 1. Check the MCPs | nothing | no | yes | - |
| 2. Check that Cap is ready | mcp:cap | no | yes | a to-do for the computer that records |
| 3. Plan the take | nothing | no | yes | - |
| 4. Record | mcp:cap | yes | yes | a to-do for the computer that records |
| 5. Check the take | mcp:cap | no | yes | a to-do for the computer that records |
| 6. Export and hand it over | mcp:cap | no | yes | a to-do for the computer that records |
| 7. Share it on the Cap library | mcp:cap | yes | no | a to-do for the computer that records |

Recording needs a screen, so a cloud session never records: steps 2 and 4 to 6 wait for the computer
with the take. Recording needs the user's yes because it captures whatever is on the target; a new take
is a new name, so it is safe to repeat. An upload makes a new Cap each time it runs, so it is not safe to
repeat: check `cap caps list --search "<title>" --json` before uploading again.

## Feedback log

This log is shared: everyone who pulls gets it, and it changes only in a pull request, never in a
session. New lessons go in your notes, outside the repo. Read them with this log before planning:

```bash
mm notes add use-cap-recorder "<what the user said> → <the rule>"   # a new lesson, dated for you
mm notes use-cap-recorder                                           # your notes for this skill
```

When the user wants them shared, `mm notes promote use-cap-recorder` offers them to this log as a pull request.
