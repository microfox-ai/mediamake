---
name: use-design-principles
description: Design on purpose with the principles of design, while making a design and when checking one — a logo, a brand kit (palette, type, logo versions, guide), a thumbnail, poster, banner, social graphic, end screen, intro frame or brand guide page. Starts from Superside's 13 (emphasis, balance, contrast, repetition, proportion, movement, white space, rhythm, pattern, hierarchy, variety, unity, harmony) and adds what they leave out (alignment, proximity and the rest of Gestalt, scale, figure/ground, legibility, accessibility). Before anything is drawn it writes a short principles brief (the one thing that leads, the ranking, the grid, the palette's roles, the type scale, the smallest size it must work at); after, a script measures what can be measured (text contrast against WCAG 2.2 and APCA, value, where the eye lands, balance, clutter and white space, the palette against the brand's, colour-blind collapses, platform safe zones, legibility at the sizes people really see it, a logo's one-colour, reverse, 16 px and profile-circle tests) and a critique names the failing principle, where, and one fix. For a brand it writes the brand's own design principles, the colour pairs that may carry text and the logo's size rules into its guide. Use when the user says "check this against design principles", "critique my design / logo / thumbnail / poster / banner", "why does this look off / busy / flat", "does it read on a phone / at small size", "is the contrast OK / is it accessible", "which option is better designed", "apply design principles", "design principles for my brand", "/use-design-principles", or when a skill making a brand, a thumbnail or a poster offers it — even when the words "design principles" are never said but a picture's quality is the question. Not for making the picture itself (the skill that makes it does, e.g. create-thumbnail or use-figcraft; this one shapes the brief and checks the result) or for a video's timing and cuts (revise-video).
metadata:
  version: 0.2.0
---

# use-design-principles

Principles are relationships between the things on a page, not things: one shape alone can't be
balanced or ranked. Elements are what is there (line, shape, form, colour, value, space, texture);
principles are how they are arranged. This skill makes those arrangements deliberate, and checks
them with numbers where numbers exist and with eyes where they don't.

There is no canonical list: authorities count 4 (Williams: contrast, repetition, alignment,
proximity), 5 (NN/g), 8 or 13 (Superside). This skill starts from Superside's 13 and adds the ones
practice can't do without. Several of the 13 overlap (emphasis sits inside hierarchy; rhythm and
pattern are kinds of repetition; unity and harmony are close), which is fine: they are lenses, not a
checklist to tick 13 times.

## The folder

| File | What | Read it when |
|---|---|---|
| `references/principles.md` | every principle and the Gestalt laws: what it is, how to apply it, how it fails, how to spot it | writing a brief, writing a critique |
| `references/type-and-colour.md` | type scales, pairing, measure, leading, tracking; palettes, roles, contrast (WCAG 2.2, APCA), colour blindness, colour on video, what is folk | a palette, a type system, any text on a picture |
| `references/layout-and-small-sizes.md` | grids, spacing, alignment, visual weight, eye-tracking evidence, thumbnails and feeds, platform sizes and safe zones | a layout, a thumbnail, a banner, a social graphic |
| `references/logos-and-identity.md` | logo principles and tests, the logo ladder, clear space and minimum sizes, identity systems, distinctive assets, what a brand guide holds | a logo, a brand kit, a brand guide |
| `references/motion.md` | the animation principles for logo reveals, intros, end screens and stings; durations and easing | anything that moves |
| `references/checks-and-critique.md` | what the script measures, how reliable each check is, the gates, and how to write a critique that is specific and consistent | every check, every critique |
| `scripts/design_checks.py` | the measurements and a contact sheet (greyscale, squint, heat map, colour-blind, small sizes, logo tests) | every check |

## The principles at a glance

Settle them in this order: the ones on top decide whether anything reads at all, the ones below
polish what reads. Polishing before ranking is the commonest way to waste a round.

| # | Principle | It asks | How it is checked |
|---|---|---|---|
| 1 | **Hierarchy** | Is there a deliberate ranking, top to bottom? At most 3 sizes, 2 large things | first-read test; blur; words read at the main view size |
| 2 | **Emphasis** | Does one thing lead, and is it the right one? | saliency heat map, rivals; "what do you see first?" |
| 3 | **Contrast** | Do the parts separate, in value first, then hue, size, weight? | value/greyscale; text contrast per word (WCAG, APCA); colour-blind sim |
| 4 | **White space** (figure/ground) | Is there room around what matters? Is the space chosen, not left over? | quiet share, edge density; squint |
| 5 | **Proximity · alignment** | Are related things close, unrelated things apart, edges shared? | the grid overlay; inner gaps smaller than outer gaps |
| 6 | **Balance** | Does the weight sit where it was meant to, symmetrical or not? | centre of visual weight vs frame centre |
| 7 | **Proportion · scale** | Do sizes relate (logo to wordmark, headline to body, colour ratios)? | the type scale; the palette's shares |
| 8 | **Repetition · rhythm · pattern** | Do devices recur on purpose, at an interval that sets the pace? | across a set: the same radius, grid, treatment |
| 9 | **Movement** | Does the eye travel in the intended order? | the heat map's peaks in order; gaze, lines and arrows |
| 10 | **Unity · variety · harmony** | Does it all belong to one system, with enough change to stay alive? | the palette against the brand's (ΔE); a set side by side |
| — | **Legibility · accessibility** | Can everyone read it at the size it is seen? | the small-size views, OCR, contrast gates, no colour-only meaning |

Gestalt (proximity, similarity, closure, continuity, figure/ground, common region, common fate) is
why 4, 5 and 8 work; `references/principles.md` has each law and its use in logos and motion.

## 1. Ask what it is

Ask only what the user hasn't said, together, as choices:

- **What it is and where it is seen**: the kind (logo, thumbnail, banner, social post or carousel,
  story, Reel or Short, pin, Dribbble shot, end screen or video frame, poster, guide page) and the
  smallest size it must work at. The kind picks the script's `--kind`, the safe zones and the view
  sizes.
- **The one thing**: what must be noticed first, and what the viewer should do or feel. Without
  it, emphasis and hierarchy can't be judged, only guessed.
- **The brand**: its kit (`brands/<brand>/` in the workspace: `colors.json`, fonts, `brandguide.md`).
  Read it before judging colour or type: a brand's palette is not re-invented here.
- **Making or checking**: a brief before the work (step 2), a check of work that exists (steps 3–4),
  or both.
- **Depth**: a quick check (the script, then the three fixes that matter most) or a full critique
  (every principle). Quick is the default for a single picture.

Read the user's notes first: `mm notes use-design-principles`.

## 2. The principles brief (before anything is drawn)

A brief of a few lines, written where the work lives (`principles.md` in the job, project or brand
folder; a new round is a new file beside the last, never over it), and handed to the skill that
makes the picture:

1. **The one thing** (emphasis) and **the ranking**: the 2–3 levels, in reading order.
2. **The grid**: format, margins (6–8% of the short side for social and posters, a working default
   rather than a sourced norm), the spacing scale,
   where the focal point sits, the zones to keep clear for the platform.
3. **Grouping**: what belongs together (proximity, common region), what stands apart.
4. **Colour**: each colour's role (lead, support, accent, neutrals) and rough share, which pairs
   carry text, value contrast first.
5. **Type**: one or two families, 2–3 weights, one scale ratio, the smallest text and its size at the
   smallest view.
6. **The smallest view**: the size it must work at, and what must still read there.
7. **For a set** (a kit, a carousel, a series): what repeats (unity) and what may change (variety).

For a brand, also its **own principles**: 3–5 lines in the brand's words, each a choice it makes
("red is light, never paint"; "one glow, one focal point"; "always a dark ground"). Superside's advice
is the reason: principles named in a brand's own terms are the words its briefs and feedback use.
`references/logos-and-identity.md` › The brand's own principles has how to find them.

## 3. Measure

```bash
uv run --with numpy --with pillow python <this skill>/scripts/design_checks.py <image or folder>... \
  --kind=<thumbnail|logo|banner|social|story|reel|pin|dribbble|frame|poster|guide|any> \
  [--palette=<brands/<brand>/colors.json or #hex,#hex>] [--out=<folder>]
uv run --with numpy --with pillow python <this skill>/scripts/design_checks.py --pairs --palette=<colors.json>
```

- It writes `<image>.checks.json` and `<image>.sheet.jpg` (a `checks/` folder beside the image by
  default) and prints a summary with flags, each tagged with its principle: **warn** asks the
  critique to look, **info** is context. It never decides alone.
- **Look at the sheet yourself**, every time: thirds, covered zones and cropped views, greyscale,
  squint, where the eye lands, red-green colour blindness, the small views, and for a logo the
  one-colour, reverse and favicon tiles.
- Check stills of motion (the frame where the logo lands, the end screen at rest), not the film.
- `--pairs` prints every pair of brand colours with its WCAG ratio, APCA Lc and what it may carry
  (body text, large text and icons, decoration only): the source of a guide's colour-pairs table.
- `tesseract` (free; `brew install tesseract`) lets it read the words and measure each word's
  contrast against the ground around it. Without it, everything else still runs.
- When the design came from code (Remotion, Figcraft, HTML), its real text boxes and colours are
  better than detection: read them from the source for exact contrast and alignment.

`references/checks-and-critique.md` says what each number means, how far to trust it and the gates.

## 4. Critique

Grounded, per principle, in the order of the table above. The numbers are authoritative for what
they measure: contrast, colours, sizes, what OCR reads. The eye is for meaning, mood and intent:
whether the right thing leads, whether it feels like the brand.

```markdown
# <piece> · critique <round>

**Works**: <what to keep, in one or two lines: it protects it from the next round>

| # | Severity | Principle | Where | What's wrong | Fix |
|---|---|---|---|---|---|
| 1 | must | contrast | the tagline, right of the logo | red on dark red is 4.0:1, dips to 2.5:1 over the texture | the light neutral, or a darker plate behind it |
| 2 | should | hierarchy | the whole frame | logo, tagline and picture at one size: nothing leads | make the logo about twice the tagline |
```

- **Severity.** *must*: fails a gate (text contrast under WCAG, a word that matters lost at the main
  view, weight under a platform's badge or outside a safe area, a mark that doesn't survive at
  16 px, colour as the only carrier of meaning). *should*: a principle clearly broken. *could*: taste
  and polish. Lead with the musts; three good fixes beat thirteen notes.
- **One fix per finding**, concrete enough to act on (a size, a colour, a position), and name the
  principle, so the next prompt or edit can name it too. "Not quite balanced yet: the weight is all
  left" is useful; "something's off" is not.
- **Comparing options**: in pairs, each pair judged in both orders, on the principles that decide
  between them. Don't rank many at once.
- **Don't trust the eye** for spelling, 1–6 px alignment, whether shapes touch, exact colours or
  contrast. Measure them, or say they weren't measured.
- **The user's taste wins** over a principle. When a choice breaks one on purpose (a deliberately
  crowded collage, red text for heat), say what it costs once and respect it.

Save it as `critique-<round>.md` beside the work, show the user the top fixes with the sheet, and
ask which to apply.

## 5. Fix and check again

The skill that made the picture applies the fixes. Run step 3 on the new version, keep the old one
beside it, and show the two sheets side by side. Stop when the musts are gone and the user is
happy; a should the user waved through stays waved through.

## 6. For a brand kit

When a brand is being built, the principles go into the kit itself:

- **The brief** (step 2) before the first logo concept, with the brand's own principles. Every round
  and every parallel thread works to it.
- **The logo tests** on every lockup and mark (`--kind=logo`): one colour, reversed, 16/32/48 px on a
  light and a dark tab, the 98 px profile circle, the squint, the doodle test. The logo ladder
  (horizontal → stacked → symbol + short name → symbol → a redrawn favicon) says which version each
  place uses. `references/logos-and-identity.md` has the tests and the size rules.
- **The palette**: roles and shares, the `--pairs` table, a red-green check of the pairs that carry
  meaning, and a shape or motif beside the colour (colour alone is rarely ownable).
- **The type**: families, weights, one scale, the roles, tracking for caps.
- **The guide**: a "Design principles" section in `brandguide.md` (and a page in a visual guide):
  the brand's principles, the colour pairs that may carry text, the logo's clear space and minimum
  sizes, the type scale, and the do/don't examples taken from real critiques.

## Where it runs

| Step | Needs | A person's yes | Safe to repeat | Without it |
|---|---|---|---|---|
| 1. Ask what it is | nothing | no | yes | - |
| 2. The principles brief | nothing | no | yes | - |
| 3. Measure | nothing | no | yes | - |
| 4. Critique | nothing | no | yes | - |
| 5. Fix and check again | nothing | no | yes | - |
| 6. For a brand kit | nothing | no | yes | - |

Step 3 runs Python through `uv` (numpy and Pillow, fetched by `uv run`); `tesseract` is optional and
adds the word reading. The fixes in step 5 need whatever the skill that makes the picture needs.

## Feedback log

This log is shared: everyone who pulls gets it, and it changes only in a pull request, never in a
session. New lessons go in your notes, outside the repo. Read them with this log before planning:

```bash
mm notes add use-design-principles "<what the user said> → <the rule>"   # a new lesson, dated for you
mm notes use-design-principles                                           # your notes for this skill
```

When the user wants them shared, `mm notes promote use-design-principles` offers them to this log as a
pull request.
