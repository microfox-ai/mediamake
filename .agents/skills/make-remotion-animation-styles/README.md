---
description: One short shot drawn in many animation styles, in code, in the MediaMake studio. Ten styles come with it, and it can cut them into a reel.
tags: animation, styles, canvas, remotion, reel, shorts, madhubani, ink wash, warli, ukiyo-e, stained glass, blueprint
headshot: headshot.jpg
nature: shared-use
---

# Make Remotion animation styles

Describe one small moment (something dives and strikes, something lands, something opens) and get it
as a 5-second clip in each of ten animation styles. The action is built once and every style repaints
it, so all the clips show the same moment. It can also cut them into a vertical reel: a title, a
numbered list, one card a style, a voice and a call to action.

It has been used for one full shot in all ten styles (the picture below). The reel has not been
built with it yet.

## How to use

1. Tell Claude the shot: "make this in 10 animation styles: <who is in it and what happens>". Say
   which styles you want when it isn't all ten, and whether you want the reel.
2. Claude builds the action in flat shapes first and shows you three frames: before, at and after the
   key moment.
3. It paints the styles one at a time, then shows them side by side in labelled grids for your review.
4. After you sign off, it renders the final clips, and the reel when you asked for one.

The review is of rendered grids: the Remotion editor and live review can't open these projects.

## The styles

Madhubani, Ink Wash, Shadow Puppet, Paper Cut-out, Stained Glass, Anime, Warli, Blueprint, Ukiyo-e and
Miniature Painting. A style of your own is added from a picture of it, or a description.

## What it uses

- [[revise-video]]: the review of the grids and of the reel.
- [[mcp/elevenlabs]]: the reel's voice, only when you want one.

## What the skill outputs

- One clip a style, 1080×1920, in the project's `out/<slug>/looks/`.
- Grids of up to four styles side by side, for review.
- The reel, when asked for, as its own project `<slug>-reel`.

![One strike in ten styles](example-styles.jpg)

One shot, just after its key moment, in each style. Top row: Madhubani, Ink Wash, Shadow Puppet,
Paper Cut-out, Stained Glass. Bottom row: Anime, Warli, Blueprint, Ukiyo-e, Miniature Painting.
