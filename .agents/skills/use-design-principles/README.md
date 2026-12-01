---
description: Claude designs on purpose and checks its work. Before anything is drawn it writes a short brief (what leads, the grid, the palette, the type scale). After, it measures the design and names the principle that fails, where, with one fix.
tags: design principles, design critique, branding, brand kit, logo, thumbnail, typography, colour, contrast, accessibility, layout, gestalt
headshot: headshot.jpg
nature: shared-use
---

# Use design principles

Good design is decisions, not luck. This skill gives Claude the principles of design (emphasis,
hierarchy, contrast, balance, white space and the rest, plus Gestalt, type, colour and legibility)
and a way to prove them on the picture: it measures what can be measured, looks at the rest, and
tells you which principle a design breaks and how to fix it.

## How to use

1. Copy the install prompt and paste it into Claude.
2. Say to Claude what you want checked or made, and what it is for:
   - **check this thumbnail against design principles**
   - **why does my logo look off?**
   - **does this banner read on a phone?**
   - **is the contrast on this poster OK?**
   - **which of these two designs is better, and why?**
   - **write the design principles for my brand**
3. Making a brand kit? [[pack-brand-kit]] offers it in its first questions: say yes and every piece
   is built on a principles brief and checked before you see it.
4. Read the critique. Each note names the principle, shows where, and gives one fix. Say which to
   apply; the skill that made the picture makes the change, and the check runs again.

## What it uses

Nothing to install. It measures with a small Python script that `uv` runs (every MediaMake computer
has it). If [Tesseract](https://github.com/tesseract-ocr/tesseract) is installed (free), it also
reads the words, to tell which ones get lost at small sizes and how much each stands out from its
background.

## What the skill outputs

- **A principles brief** (`principles.md`) before a design is made: the one thing that leads, the
  ranking, the grid, the palette's roles, the type scale, the smallest size it has to work at. For
  a brand, the brand's own principles in its own words.
- **A check sheet** for every picture: thirds and the platform's covered zones, greyscale, a squint
  view, where the eye lands, red-green colour blindness, the sizes people really see it at, and for
  a logo the one-colour, reversed and favicon tests. Its numbers go in a `.checks.json` beside it.
- **A critique** (`critique-<round>.md`): what works, then a table of fixes by severity, each with
  its principle, where, and what to change.
- **For a brand**: the colour pairs that may carry text, the logo's size rules and a "Design
  principles" section for its guide.

A logo's sheet. The one-colour tiles show what the mark's shape is without its colours, and the
tabs at 16 to 98 px show what survives as a favicon and a profile picture:

![Check sheet for a logo mark](examples/logo-checks.jpg)

A YouTube banner's sheet. The green box is the area every device shows, the heat map shows the
logo and tagline drawing the eye inside it, and the bottom row is what a phone and a TV show:

![Check sheet for a YouTube banner](examples/banner-checks.jpg)
