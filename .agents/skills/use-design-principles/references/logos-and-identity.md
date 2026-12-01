# Logos and identity

A lookup for making and checking a logo, a brand kit and a brand guide. Each rule says how far to
trust it: **(official)** a standard, a platform's own spec or a brand's own published guide;
**(research)** peer-reviewed or institute research; **(practitioner)** consistent advice from
designers, their books and the design press; **(folk)** widely repeated, or a proposal, not shown.

## Contents

- Logo principles, reconciled: what the canon agrees on, as one list
- The logo tests: a pass/fail checklist, and which the script runs
- Logo types: which fits when
- The logo ladder, clear space and minimum sizes
- Gestalt in a mark: closure, figure/ground, negative space
- Identity systems and distinctive assets: consistency, flexibility, what is ownable
- The brand's own principles: how to find and word them
- What a brand guide holds: sections, the misuse page, motion in brief
- Platform kit: official sizes · Sources

## Logo principles, reconciled

| Who | What they hold (paraphrased) | Trust |
|---|---|---|
| Paul Rand, *Logos, Flags, and Escutcheons* (1991) | A logo identifies; it doesn't explain or sell. Like a flag or a signature, it takes its meaning from what it stands for, by association, and works only once it is familiar. Simple, distinctive, memorable, timeless. Literal fit isn't needed (the Mercedes star, Lacoste's crocodile). Don't change it for fashion. | practitioner (the canon) |
| Sagi Haviv (Chermayeff & Geismar & Haviv, *Identify*) | Appropriate (its feeling fits the brand), distinctive and memorable (passes the doodle test), simple (works at every size). Black and white first, colour after. One idea per mark. Change the marketing before the logo. | practitioner (talk summaries, an interview) |
| David Airey, *Logo Design Love* | Simple, relevant, distinctive. Working rules: keep it simple, make it relevant, draw on tradition, aim for distinction, make it memorable, think small, focus on one thing. | practitioner |
| Henderson & Cote (1998, *Journal of Marketing*) | Three design dimensions: elaborateness, naturalness and harmony (the parts fit together). Logos with the best image are moderately elaborate and fairly natural. The dimensions held across the West, Asia and Russia in a follow-up. | research |

Use them as one list. The first four are not negotiable; the rest take judgement.

1. **Simple enough for 16 px and one colour.** Every source agrees: each extra detail is one more
   thing that breaks small.
2. **Distinctive in its category.** It looks like no other mark in the same niche (tests 11–12).
3. **One idea.** If describing it takes two sentences, it is two logos (Haviv, Airey).
4. **Black and white first.** A mark that works without colour works better with it (Haviv).
5. **Identify, don't explain.** Don't reject a distinctive mark because it doesn't picture what the
   brand does; meaning arrives by association and repetition (Rand; Romaniuk, below).
6. **Appropriate by feel, not by picture.** Rand downplays fit; Haviv and Airey ask for it. Reconciled:
   weight, rhythm, shape and colour should feel like the brand; a literal picture is optional.
7. **Moderate, harmonious detail.** Not so bare it is generic, not so detailed it breaks small; the
   parts share stroke widths, terminals and corner radii (Henderson & Cote; Gestalt similarity).
8. **Give it time.** Familiarity is what makes a logo work. Don't change it per video or per season,
   and don't over-iterate on first impressions; early backlash to a new mark usually fades (Rand, Haviv).

## The logo tests

Run 1–9 on every lockup and mark before any other asset is made (`design_checks.py --kind=logo`,
then look at the sheet). Run 10–14 before a mark is picked. A fail on 1, 4, 5 or 13, or a trademark
conflict (12), is a **must** in the critique; the rest are **should**. Script flags ask the critique to
look; they never fail a mark alone.

| # | Test | Pass when | Who runs it |
|---|---|---|---|
| 1 | 16 px on a light and a dark tab | the mark (not the wordmark) is still recognisable at 100% zoom | **script**: renders 16/32/48/98 px on both tabs, enlarged with hard pixels; warns when under 80% of the drawing survives at 16 px (`detail_kept_16px`). **Eyes** decide "recognisable" |
| 2 | 32 and 48 px | as 1, and counters and gaps stay open | script renders; eyes judge |
| 3 | 98 px profile circle | nothing that matters is clipped by the inscribed circle, with 10–15% padding; still reads at about 40 px (comment size) | **script** shows the 98 px view as a circle on both tabs and measures how much of the mark the circle cuts (`circle_cut`; warns over 2%, a note only for a wide lockup); **eyes** judge the padding and the 40 px read |
| 4 | One colour, black on white | it reads with no gradient, shadow, glow or colour difference doing the work | script makes a flat one-fill tile; eyes judge |
| 5 | Reversed, white on near-black | it still reads; counters and negative space don't close up | script tile; eyes |
| 6 | Colour on light and on dark | both read, or the guide says which version goes on which ground | script tiles; eyes |
| 7 | Squint / blur | the silhouette and the key negative space survive (try a 2–4 px blur at 256 px) | script's squint tile; eyes. No sourced pass threshold (practitioner) |
| 8 | Thin strokes | strokes survive the reduction | **script** warns when over 55% of the mark at 64 px is edge (`edge_share_64px`) |
| 9 | Wide lockup | the square places have a version | **script** notes a lockup wider than 2.2:1: avatar and favicon need the mark alone or a stacked version |
| 10 | Doodle test | it can be described in one sentence and redrawn from memory in about 10 strokes | **eyes**: write the sentence, sketch from it, compare. Best: a **person** who saw it once draws it later (Haviv; the 10 strokes is a rule of thumb) |
| 11 | Distinctiveness | it doesn't resemble the category's marks or the category's default look | eyes: side by side with 10–20 marks from the niche, plus a reverse image search; a **person** confirms (practitioner) |
| 12 | Trademark | no similar registered mark in the brand's classes | a **person**: a USPTO, EUIPO or WIPO Global Brand Database search. A search is not legal clearance (practitioner) |
| 13 | Spelling | every letter matches the name as written, in every version | OCR helps; a **person** confirms letter by letter. Never trust the eye or an image model: image models misspell |
| 14 | Real surfaces | it holds as an app icon, a watermark over footage, on a dark banner, in print | eyes on mock-ups (practitioner) |

When a test fails (practitioner unless marked):

- **Small sizes**: drop the text, keep the symbol or initial, and redraw the L5 favicon rather than
  shrinking it: heavier strokes, fewer parts, wider gaps, 2–3 colours at most, neighbouring colours
  pushed apart because they blend and darken small (Google, official).
- **One colour or reversed**: the idea lives in a gradient or a colour difference; move it into shape.
  Draw the reverse for dark grounds (counters may need opening), don't just invert it.
- **Circle**: scale the mark into the inscribed circle. **Doodle**: cut parts until one sentence
  describes it. **Distinctiveness**: change what the category shares (colour, motif, letter style).

## Logo types

Working guidance: this is the industry's usual taxonomy, not checked against one primary source.

| Type | What it is | Fits when | Watch |
|---|---|---|---|
| Wordmark | the name in custom or modified type | a short, distinctive name | weak at favicon and avatar sizes: pair it with a lettermark or symbol for small places |
| Lettermark / monogram | 1–3 initials | a long name, or one known by its initials (MIT Media Lab's ML) | initials alone are hard to own: give them a distinctive drawing |
| Pictorial / mascot | a recognisable object or character | avatars, stickers, a face for the brand | must pass the doodle test; a character doubles as a distinctive asset (see Identity systems) |
| Abstract | a shape with no literal meaning | a brand with reach and patience | gains meaning only through repetition (Rand; Haviv's Chase octagon): risky for a new brand with little reach |
| Emblem / badge | text inside a shape | a crest, club or heritage feel | fails small: always ship a reduced inner mark |
| Combination | symbol and wordmark | the default for a kit | it is what yields the ladder below |

## The logo ladder, clear space and minimum sizes

A kit ships a family of versions, not one file (official: Spotify, Google and MIT Media Lab all do).

| Rung | Version | Used for |
|---|---|---|
| L1 | horizontal lockup | website header, banner, wide places |
| L2 | stacked lockup | square posts, merch, end cards |
| L3 | symbol + short name | small headers, lower thirds, compact end cards |
| L4 | symbol only | avatar, app icon, watermark |
| L5 | favicon, redrawn | 16/32/48 px tabs and icons |

- **L5 is redrawn, not shrunk.** Google's compact G (2015) was derived from the logotype's G with
  heavier weight so it holds small, built on the product-icon grid, with optical corrections (the curve
  refined to avoid an "overbite") and colours tuned because neighbours blend at small sizes (official).
- **Responsive logos** (Joe Harrison): marks shed detail as space shrinks; the ladder does it in steps (practitioner).
- **Clear space is a fraction of the mark, not pixels**, so it scales: Spotify uses half the icon's
  height; MIT Media Lab uses two units of its 7×7 grid all round (official).
- **Minimum sizes for both the lockup and the symbol.** Spotify: the full logo never under 70 px on
  screen or 20 mm in print, the icon never under 21 px or 6 mm (official). Starting points for a new
  kit: the lockup at least 120–160 px wide on screen, the symbol below that, the L5 redraw at
  16–48 px (folk: a proposal, not a sourced norm).
- **Inside a lockup** the gap between mark and wordmark is smaller than the clear space around the
  whole, so the two read as one unit (proximity; practitioner).
- **A colourway per ground.** Spotify allows its green logo only on black, white or non-duotoned
  photos; elsewhere a mono version, black on light and white on dark (official). Write the same rule
  for every version.
- **Say which part may stand alone.** Spotify's icon may; its wordmark may not (official).
- **The symbol alone is earned.** Mastercard dropped its name from the symbol in 2019, after 20+
  months of research found more than 80% recognised it without the name (another report says over
  three quarters) (official). A new brand keeps its name beside the symbol wherever there is room.
- **Lockup proportions** (symbol to wordmark) have no sourced norm: measure yours, write the ratio down.

## Gestalt in a mark

The laws in full are in `principles.md`; these are the ones a mark lives on.

- **Closure**: the eye completes gaps (the WWF panda, IBM's stripes). A gap must survive the
  smallest size, or the shape falls apart (practitioner).
- **Figure/ground**: negative-space marks (the FedEx arrow between the E and the x). Its designer,
  Lindon Leader (Landor, 1994), says the arrow was noticed in an internal critique and calls it a
  bonus, not the point; no controlled study shows such marks improve recall. Treat a hidden device
  as a bonus that must pass test 1, never as the idea. Unwanted reversals come from shapes of equal
  area and equal value.
- **Similarity and proximity**: repeated stroke widths, terminals and radii make the parts one mark;
  the lockup gap rule above makes mark and name one unit.
- **Prägnanz and symmetry**: simple, symmetric, convex silhouettes are recognised and remembered
  (research: the Gestalt grouping literature; Henderson & Cote's harmony).

## Identity systems and distinctive assets

**Consistency vs flexibility.** Fix the core codes, let the expressions vary, and make the variety
come from a rule (practitioner, from the cases below).

- Fixed: the logo's geometry, one or two signature colours in a set ratio, one display face, one motif
  or mascot, one sonic sting. Free: backgrounds, art and photos, layouts, accent colours per series.
- MIT Media Lab (Pentagram, 2014): an ML monogram on a 7×7 grid, and from the same grid a related
  glyph for each of its 23 research groups, with Helvetica as the support face (official).
- Google (2015): a fixed logotype, the compact G, and the dots, a motion element with defined states
  (listening, thinking, replying, not understanding, confirming) (official).
- The test of a flexible system: could someone make a new variant from the rule alone, and does it read
  as the brand beside the others? If each variant needs fresh taste, it is ad hoc redesign.

**Distinctive brand assets** (Jenni Romaniuk, Ehrenberg-Bass Institute; research, partly via summaries).

- Any sensory cue can be one: a shape, colour, face, character, words, font, a recurring moment, a sound.
- Two measures: **fame** (the share of category buyers who link it to the brand) and **uniqueness**
  (it brings only this brand to mind). Famous and unique: use and protect. Famous, not unique: a
  category cue everyone shares. Unique, not famous: invest, repeat it. Neither: drop or redesign.
- The louder the creative around it, the harder the branding has to work to be noticed.
- In one study of 44 assets, the logo was the most ownable type; colours, fonts and slogans scored low
  on uniqueness alone (research, read via a summary only).
- So lead with the logo and a unique shape, motif or character, and **combine** colour with them (a
  colour pair plus a shape), never colour alone. Avoid the category's default palette as the main
  code (say neon purple for synthwave, red and black for dark action content): famous, not unique.
- Building meaning into an asset can cost uniqueness (Romaniuk). Meaning is a bonus, not a requirement.

**Repetition and unity.**

- Fame comes from repeating the same codes: the same intro sting, end-card layout, watermark position
  and thumbnail treatment on every upload (practitioner). A small brand has little reach, so
  consistency is how it compounds. No source says how long fame takes to build.
- Change the touchpoints before the logo (Haviv, citing the Gap's 2010 redesign backlash). Rand: ABC
  kept its mark once research showed how well people knew it.

## The brand's own principles

Three to five lines, in the brand's own words, each a choice the brand makes. They are the words its
briefs, prompts and critiques use, so a critique can say "breaks principle 2" instead of "feels off".

**Where they come from**

1. **The essence**: the one-line idea and 3–5 personality words. Turn each word that matters into a
   visual choice ("calm" becomes "one focal point, wide margins").
2. **The audience and where they see it**: a phone feed, a TV, print. That sets the smallest view and
   how loud the contrast has to be.
3. **The choices it already makes**: lay the logo and its 5–10 best pieces side by side and name what
   they all share. What the user cut in every critique round is a principle too ("no glow").
4. **The category**: what everyone in the niche does that this brand won't. Distinctiveness lives there.

**A well-formed principle**

- is a **choice**: its opposite is a reasonable choice another brand makes;
- **rules something out**, by name or plainly;
- is **testable on a picture**: two people looking at one picture agree whether it holds;
- is **this brand's**: it couldn't be pasted into another brand's guide unchanged;
- fits on **one line**.

**How each classic principle plays for this brand.** Decide each on purpose:

| Principle | One way reads as | The other way reads as |
|---|---|---|
| Balance | symmetrical: stable, formal, institutional (practitioner) | asymmetrical: energetic, modern, harder to get right (practitioner) |
| Rhythm | wide, even intervals: calm (practitioner) | tight intervals: fast; growing intervals: accelerating (practitioner) |
| Variety | 1–2 dimensions change between pieces, the rest hold: one family (practitioner) | many change: lively, but hard to keep as one brand |
| White space | generous: calm, premium, confident (folk) | dense: abundant, loud, urgent (folk) |
| Contrast | high value contrast: bold, direct (folk) | close values: soft, quiet (folk); words still need WCAG contrast (official), so softness lives in the ground |
| Colour count | few colours with strict roles: focused, easier to own (folk) | many: playful, harder to own (folk) |

**Examples**

| Badly formed | Why it fails | Well formed |
|---|---|---|
| "Bold and modern." | adjectives every brand claims; nothing ruled out | "Heavy type, 700 or more, set tight; one word per piece may break the grid." |
| "Use colour thoughtfully." | no choice is made | "The accent covers under a tenth of any piece and marks the one thing, never decoration." |
| "Clean and minimal." | can't be checked on a picture | "One focal point, and at least a third of the frame left empty." |
| "Fun but professional." | two moods, no ruling between them | "Asymmetric layouts; the only centred thing is the logo lockup." |

Write them into the brief and the guide's Design principles section, and check every critique against
them. A principle the user keeps overriding is the wrong principle: rewrite it with them.

## What a brand guide holds

Published guides share a core (name, logo, colour, type, imagery, downloads); mature ones add motion
and sound (Spotify, Mailchimp, Google, GitLab, Atlan). Wheeler's *Designing Brand Identity* frames the
whole job as research, strategy, design, launch and governance (practitioner).

| Section | What it holds |
|---|---|
| Essence | the one-line idea, audience, 3–5 personality words, the brand's own principles, tagline |
| Voice | tone; words it uses and avoids |
| Logo | the ladder (L1–L5) and where each goes; clear space as a fraction of the mark; minimum sizes for lockup and symbol; colourways (full colour, one colour, reversed) and the ground each sits on; what may stand alone; the misuse page |
| Colour | each colour's role and share; HEX and RGB (CMYK for print); the pairs that may carry text, from `--pairs` (body text, large text and icons, decoration only) |
| Type | display and text families, weights, one scale, roles, smallest sizes (thumbnail words, lower thirds), licences |
| Graphic devices | motif, pattern, grid, mascot rules |
| Imagery | crop, treatment, where text sits |
| Motion | named logo animations, durations, eases, holds, banned reveals (below; `motion.md`) |
| Sound | the sting (length, key, stems); music-bed rules |
| Templates | thumbnail, end screen, lower third, social post |
| Platform kit | sizes and safe areas (below) |
| Downloads | files by version, colourway and size, with a naming rule |

- **Numbers, not adjectives.** Mailchimp gives clear space only as "plenty"; Spotify gives half the
  icon height. Only the second can be checked.
- **One master, versions generated.** Google keeps thousands of SVG variants (by size, colour and
  background) generated from one source-controlled place, never redrawn per use (official).

**The misuse page.** Show rendered wrong examples, not just words (Spotify's itemised list,
Mailchimp's fine print; official):

- **Shape**: stretched, squashed or rotated; lines filled in or shapes outlined; parts rearranged or
  rescaled; new shapes built from it; used inside a sentence or as a letter.
- **Colour and effects**: recoloured off-palette or in the wrong colourway for its ground; drop
  shadow, glow, bevel or outline added.
- **Placement**: on a busy or low-contrast ground; inside its clear space; under its minimum size;
  the wordmark without the symbol where the guide forbids it.
- **Use**: files altered, combined with other graphics, or used to imply endorsement (Mailchimp).
- Add the don'ts real critiques caught: a mistake that already happened is the best example.

**Motion identity, in brief** (`motion.md` has the detail):

- Two named animations: a hero ident for big moments, a short everyday sting for outros and social
  (Atlan). One sanctioned reveal, the rest banned (GitLab: a stroke trace only, no fades or scale-ins).
- Durations and cubic-bezier eases as numbers in the guide (Atlan), not in an editor preset (GitLab's
  live in an After Effects preset, which doesn't travel to code). All official.
- Hold the final logo 1.5 s or more, never show it under 1 s, no handles or QR codes on the closing
  card (Atlan; official). A sonic sting runs about 3 s (Netflix, Intel), its accent on the frame where
  the logo locks (practitioner).

## Platform kit

| Asset | Rule | Trust |
|---|---|---|
| YouTube profile picture | renders at 98×98; up to 15 MB; JPG, GIF, BMP or PNG, no animated GIF; square crop, shown as a circle | official (YouTube Help, checked 2026-12-01). The circle is common knowledge; the usual 800×800 upload is not on the current page |
| YouTube banner | minimum 2048×1152 (16:9), 2560×1440 recommended, up to 6 MB; text and logos in the centred safe area, 1235×338 at the minimum (about 60% × 29%); cropped per device | official. About 1546×423 at 2560×1440 is third-party, the same proportion |
| YouTube watermark | square, at least 150×150, under 1 MB; the whole video, from a set time, or the last 15 s; not on made-for-kids videos; hidden during end screens | official |
| YouTube end screen | the last 5–20 s of a video of 25 s or more; up to 4 elements on 16:9; custom element images at least 300×300; no published pixel safe area | official |
| Open Graph image | at least 1200×630, near 1.91:1; minimum 200×200; up to 8 MB; cached by URL, so a changed image needs a new URL | official (Meta) |
| Favicon in Google Search | square, at least 8×8, larger than 48×48 recommended; a stable URL | official (Google) |
| Favicon set | 16/32/48 px redraws; a 180×180 Apple touch icon; 192 and 512 px web-app icons | practitioner (not checked against Apple or W3C) |
| Instagram | 1080×1080, 1080×1350 (4:5), 1080×1920 (9:16); a 3:4 1080×1440 grid reported as new | third-party; sources conflict, re-check at kit time |

What goes where (practitioner):

- **Avatar**: the L4 symbol inside the inscribed circle with 10–15% padding; test at 98 and about 40 px.
- **Watermark**: the L4 symbol in one colour, a transparent PNG (white with a faint dark edge, or the
  brand colour), so it reads over any footage.
- **End card**: carries the logo itself (the watermark is hidden there) and leaves the element zones
  empty, since YouTube draws the clickable elements over them. Check against Studio's own template;
  with no official margin, keep at least 5% from the edges.
- **Banner**: logo, name and tagline inside the safe area, the rest bleed. **Open Graph**: logo and
  title in the centre, since some surfaces crop toward square.

## Sources

- Rand 1991: https://www.paulrand.design/writing/articles/1991-logos-flags-and-escutcheons.html
- Haviv interview: https://sixtysixmag.com/sagi-haviv/
- Airey, *Logo Design Love* ch. 3: https://www.oreilly.com/library/view/logo-design-love/9780135476727/ch03.xhtml
- Henderson & Cote 1998: https://newion.uwinnipeg.ca/~ssingh5/Lm/logo-guide.pdf
- FedEx arrow, Leader interview: https://thesneeze.com/the-man-behind-the-fedex-logo/
- Gestalt (closure, Prägnanz): https://ixdf.org/literature/topics/gestalt-principles
- Spotify design guidelines: https://developer.spotify.com/documentation/design
- Google identity: https://design.google/library/evolving-google-identity
- MIT Media Lab: https://pentagram.com/work/mit-media-lab/story
- Mastercard: https://newsroom.mastercard.com/news/press/2019/january/mastercard-evolves-its-brand-mark-by-dropping-its-name/
- Distinctive assets: https://marketingscience.info/news-and-insights/brands-need-distinctive-assets
- Mailchimp brand assets: https://mailchimp.com/about/brand-assets/
- GitLab motion: https://design.gitlab.com/brand-design/motion
- Atlan motion: https://atlan.com/brand/motion.md
- Superside (balance, rhythm, variety): https://www.superside.com/blog/principles-of-design-guide
- YouTube branding: https://support.google.com/youtube/answer/10456525
- YouTube end screens: https://support.google.com/youtube/answer/6388789
- Open Graph images: https://developers.facebook.com/docs/sharing/webmasters/images/
- Favicons in Search: https://developers.google.com/search/docs/appearance/favicon-in-search
