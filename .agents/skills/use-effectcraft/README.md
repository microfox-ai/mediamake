---
description: Claude makes motion graphics in EffectCraft, the free, open-source After Effects-style app. Lower thirds, title cards, logo stings and headlines over footage, rendered with real transparency for your editor, as H.264 or as Lottie, and built as templates so the next name is one command. Every render is measured and its frames checked; then you open the project in EffectCraft and change anything yourself.
tags: motion graphics, effectcraft, after effects, lower third, title card, logo sting, alpha, transparency, prores 4444, webm, lottie, templates, keyframes, expressions, 3d camera
headshot: headshot.jpg
nature: shared-use
type: mcp-use
source: https://github.com/storytold/effectcraft/tree/main/.opencode/skills/effectcraft
credit: Storyteller (ArtCraft)
license: MIT OR Apache-2.0
---

# Use EffectCraft

Claude animates. You decide how it should look. Say what the graphic is, its words and colours, and
where it goes: Claude builds it in EffectCraft as a real project (named layers, keyframes with
easing, expressions, styles, effects), looks at its frames and measures each render, and hands you
the files. A graphic you will use again becomes a template: the next speaker's name is one line.

Based on [storytold/effectcraft](https://github.com/storytold/effectcraft/tree/main/.opencode/skills/effectcraft), by Storyteller (ArtCraft) (MIT OR Apache-2.0).

## How to use

1. Copy the install prompt and paste it into Claude. Install the EffectCraft MCP too; the EffectCraft
   app comes with it on Windows, as a `.dmg` on a Mac.
2. Say what you want, with the words and where it goes: **make a lower third for Alex Rivera, Head of
   Motion, a dark bar with our teal accent, as a ProRes with alpha for my edit**, **a three second
   logo sting for ORBIT**, **put "The light comes back every morning" over this clip as a Short**,
   **export it as Lottie**, **a slow 3D camera move around the title**.
3. Look at the contact sheet and the files it gives you and say what to change. It tells you what it
   measured (size, length, transparency, the exact colour), never how it moves: watching is yours.
   A preview over footage uses your clip, or one with no people in it.
4. Need it again? Say **make it a template**, then **one for each of these speakers**: each is
   rendered from the same template with its own name.
5. Say **let me change it myself**. It opens the project in EffectCraft. Change anything, save, then
   say **bring it back** and Claude renders your version as a new file.

## What it uses

- [[mcp/effectcraft]] (required): Claude builds, changes and renders the project through it. Its
  command line, `effectcraft-cli`, does the same with step lists and renders templates.
- The media library: footage, logos and fonts are read from it where they are.
- [[use-filmcraft]] or [[make-kinetictype]] (optional): where an overlay usually goes next, as a
  ProRes 4444 in a FilmCraft edit or a WebM with alpha in a Remotion video.

## What the skill outputs

An `.ecproj` project you can open and change, and its renders in the job's folder: ProRes 4444 or
WebM with alpha (or PNG frames) for overlays, H.264 at 720p for watching and posting, GIFs, Lottie
JSON for apps and sites, and `.ectemplate` files that render again with new words and colours. Each
comes with a contact sheet and what was measured.

A lower third with transparency, its frames drawn over a checkerboard: the accent strip grows, the
bar wipes on from under it, the name fades up letter by letter, then the title:

![Three frames of a dark lower third with a teal accent strip coming on over a transparent background](previews/lower-third.jpg)

The same template rendered with two other sets of values; the bar grows with a long name and the
title follows the accent colour:

![Two renders of one lower-third template: a long name with an amber accent, a short one with a violet accent](previews/template-values.jpg)

A logo sting: the ring draws itself on, the mark grows in and pulses, the word tracks in. Also
exported as Lottie:

![Four frames of a logo sting: a ring drawing on around a pink star, the word ORBIT](previews/logo-sting.jpg)
