# Type and colour

A lookup for setting up a type system or a palette, and for any text on a picture. Rule first, numbers beside it, trust after.

**Trust tags**: (standard) a published standard, or a platform's or licence's own rules · (research) peer-reviewed evidence · (practitioner) a recognised typographer, type designer or design system · (folk) repeated everywhere, no traceable source. *Computed*: arithmetic from a standard formula. *Proposed*: a check this skill suggests without a source.

## Contents

1. [Type](#1-type): families and weights · pairing · scales · measure, leading, tracking, optical sizes · hierarchy · minimum sizes · text spacing · licences
2. [Colour](#2-colour): roles · 60-30-10 · harmonies · psychology · value first · OKLCH ramps · light and dark · video · colour blindness
3. [Contrast](#3-contrast): WCAG 2.2 · APCA · worked examples · tone gaps · 4. [Brand guides](#4-type-and-colour-in-a-brand-guide): what they hold, examples, a template · 5. [Quick checks](#5-quick-checks) · 6. [Sources](#6-sources)

## 1. Type

### Families and weights

- **Default: one family, 2–3 weights.** A family with a wide weight range (variable if possible) carries a whole hierarchy; a superfamily (serif and sans on one skeleton) gives contrast without a second face (practitioner: Google Fonts Knowledge). Material 3 runs 15 type roles on two weights, 400 and 500 (practitioner).
- **Optional: one display face** for headlines, thumbnails, idents and lines beside the logo; the text face keeps body, UI and captions.
- **Never more than 3 families**, counting a monospace or script face (practitioner; no evidence supports any number).
- **Weights by job**: 400 body · 500–600 labels and UI · 700–900 display only. Short words on thumbnails and idents: 700–900, since heavier weights stay legible smaller at the same contrast (APCA table, §3).
- Bold and italic sparingly, never together (practitioner: Butterick). The guide lists the allowed combinations.

### Pairing

- **Contrast on one axis, concord on the rest**: clearly different on one thing (serif/sans, geometric/humanist, condensed/normal, display/text), alike in skeleton, proportions and x-height. The hard part is "different, but not too different" (practitioner: Google Fonts Knowledge). A superfamily is the safe pair.
- **Never two faces of one genre that differ only slightly** (two geometric sans): it reads as a mistake.
- **Match x-heights** by scaling the second face until its x-height meets the first's (practitioner). Check: x-height ÷ cap height of the two within about ±5% after scaling (proposed).
- **Coverage**: both faces cover every language and script the brand writes in. Check non-Latin scripts before choosing.

### Type scales

A modular scale multiplies a base size (usually body) by one ratio to go up and divides to go down (practitioner: Tim Brown, after Bringhurst). Brown anchors it twice: the size where the body face looks crispest, plus one important size set by eye (a headline), both stepped by the same ratio. Round freely and write the arithmetic down. From a 16 px base (computed; round to whole px on screens):

| Ratio (conventional name) | −2 | −1 | 0 | +1 | +2 | +3 | +4 | +5 |
|---|---|---|---|---|---|---|---|---|
| 1.2 (minor third) | 11.1 | 13.3 | 16 | 19.2 | 23.0 | 27.6 | 33.2 | 39.8 |
| 1.25 (major third) | 10.2 | 12.8 | 16 | 20 | 25 | 31.3 | 39.1 | 48.8 |
| 1.333 (perfect fourth) | 9.0 | 12.0 | 16 | 21.3 | 28.4 | 37.9 | 50.5 | 67.3 |
| 1.5 (perfect fifth) | 7.1 | 10.7 | 16 | 24 | 36 | 54 | 81 | 121.5 |
| 1.618 (golden) | 6.1 | 9.9 | 16 | 25.9 | 41.9 | 67.8 | 109.7 | 177.4 |

- **Low ratios (1.2–1.25)** for dense UI and long documents (many close steps); **high ratios (1.5–1.618)** for posters, thumbnails and idents (few levels, big jumps) (practitioner).
- **Video and thumbnails: base the scale on the frame**, not on 16 px. Set the smallest line that must read at the smallest view, then go up by a high ratio. A thumbnail needs 1–2 levels.
- **Material 3 is not a strict scale**: its steps run from 1.09 to 1.375 (computed from 57, 45, 36, 32, 28, 24, 22, 16, 14 px). A ratio is a starting grid; no study shows one ratio reads better (folk).
- **Every size maps to a named role** (display, headline, title, body, label, or the brand's names), and adjacent roles differ by ≥1.1× unless weight or colour changes too (proposed).

### Measure, leading, tracking, optical sizes

| Setting | Rule | Trust |
|---|---|---|
| Measure | 45–75 characters, 66 ideal (spaces count); 40–50 per column; Butterick allows 45–90 | practitioner: Bringhurst, Butterick |
| Captions, lower thirds | well under 66; subtitle norms of ~37–42 a line are unverified | — |
| Leading, body | 120–145% of the size (Material body: 1.33–1.5) | practitioner: Butterick, Material |
| Leading, headings / display | ~1.2–1.3 / ~1.0–1.15 (Material display: 1.12–1.22) | practitioner (computed from Material) |
| Leading, multi-line all-caps display | ~0.9–1.0 (caps have no descenders) | practitioner, unsourced |
| Paragraphs | indent 1–4× the size, or 4–10 pt between: never both | practitioner: Butterick |
| Tracking, all caps and small caps | +5–12% of the em; kerning always on | practitioner: Butterick |
| Tracking, large display / under ~12 px | tighten ~1–3% of the em from the font's default / loosen a little | practitioner |

**Tracking depends on the font's own spacing.** Inter's designer publishes a size-based formula: tracking (em) = −0.0223 + 0.185 × e^(−0.1745 × size px) (practitioner). It gives (computed) 8 px +0.024 · 10 px +0.010 · 12 px 0.000 · 14 px −0.006 · 16 px −0.011 · 24 px −0.020 · 32 px and up −0.022. Material sets Roboto at 16 px to +0.031 em, the opposite sign: use a formula only for the font it was made for, and judge other fonts by eye. All caps is fine for under a line; centred text sparingly (practitioner: Butterick).

**Optical sizes.** A family's optical sizes (Text and Display cuts, or the `opsz` axis) are drawn for their size, and x-height and proportions change between them (practitioner). Use the small cut for small text and the display cut for headlines, and redo pairing checks per cut. No sourced size for the switch.

### Hierarchy with size, weight and colour

Size does most of the work; weight, value (lightness), case and tracking add to it. Material 3 builds a full hierarchy from size steps and two weights (practitioner). Two levers per level read clearly; one weak lever (a 1.1× step alone) reads as an accident (proposed). Thumbnails: headline ≥2× the secondary text (proposed in `layout-and-small-sizes.md`).

### Legibility, readability and minimum sizes

- **Legibility**: can a glyph or word be told apart? Size, x-height, letter shapes, weight and luminance contrast decide it. Thumbnails, idents, logos and end screens are legibility problems.
- **Readability**: can a passage be read in comfort? Measure, leading and hierarchy decide it. Guides, descriptions and long captions are readability problems.

| Where | Minimum | Trust |
|---|---|---|
| Web body text | 15–25 px | practitioner: Butterick |
| UI floor | 12 px body; 11 px/500 labels with +0.5 px tracking | practitioner: Material 3 |
| WCAG "large text" | ≥24 px, or ≥18.67 px (~18.5) bold | standard |
| Any text | size, weight and contrast together: the APCA table (§3) | practitioner (draft) |
| Thumbnail headline | cap height ≥ ~12–13% of frame height (≥ ~90 px on 720); 15–20% safer for the main word | inference from research (critical print size at the 168 px sidebar view) |
| Thumbnail words | ≤5, ideally 2–4: short words make the size possible | practitioner |
| Subtitles, lower thirds | no sourced share of frame height found | gap |

- YouTube thumbnails: 16:9, at least 640 px wide, 3840×2160 recommended, up to 50 MB; 1280×720 is within spec (standard: YouTube Help).
- Thin faces render fainter than their colour (anti-aliasing): give them a margin above the minimum (standard: W3C Understanding 1.4.3).
- Verify by rendering at the real view sizes, not by reasoning: the script's small views and OCR (`layout-and-small-sizes.md` has the sizes).

### Text spacing (WCAG 1.4.12)

Live text (web pages, HTML guides, app screens) must lose nothing when a reader sets line height to 1.5× the size, paragraph spacing 2×, letter spacing 0.12× and word spacing 0.16× (standard: WCAG 2.2 AA). Leave room in boxes and buttons; never fix a height around one line. A baked picture can't be restyled, so it doesn't apply there.

### Font licences

- **OFL** (most Google Fonts; some are Apache 2.0), per the OFL FAQ (standard):
  - Logos, posters, thumbnails, video titles, merchandise: allowed commercially, no permission, credit optional; the artwork is not under the OFL. Output from AI design tools is normal use.
  - Embedding in PDFs and documents, full or subset: allowed. Apps carry the copyright, the licence notice and its text (an About screen). Webfonts through @font-face: allowed.
  - Bundling in software that is sold: allowed. Selling the font files alone: not.
  - Modifying is allowed, but the result stays OFL and may not use a **Reserved Font Name**. RFNs are optional and none is reserved by default: read the font's copyright line. **Subsetting a webfont counts as modifying it.**
  - Reshaping its letters into a wordmark makes artwork: fine. Shipping a modified font file under a reserved name, or rebuilding OFL fonts under another licence: not.
- **Commercial fonts** often license desktop, web, app and video use separately: check the one the job needs (practitioner, general).
- **In the kit**: each font's licence (OFL, Apache 2.0, commercial), its source URL, and `OFL.txt` beside any font file shipped.

## 2. Colour

### Palette roles

| Role | How many | Job |
|---|---|---|
| Lead (primary) | 1 hue, usually the logo's | brand moments, primary actions, the colour people remember |
| Support and accent | 0–2 in all | support adds range; the accent is sparing (calls to action, highlights; on a thumbnail, the one saturated colour that pops) |
| Neutrals | 1 ramp | text, grounds, dividers; tinted a little toward the lead hue (OKLCH chroma ~0.005–0.02) |
| Semantic | only with UI | error, warning, success |

- Each role gets a **tonal ramp of ~10–13 steps** (50…950, or tones 0–100) built in a perceptual space, not hand-picked tints: about 3–5 hues × 10–13 steps (practitioner: Material, Atlassian). Mark the step that is the true brand colour; it often falls between stops.
- Name each colour twice: by role (for the system) and by a brand name (for people), as Mailchimp names a "hero colour" and an accent.
- Choose brand colours for **difference from competitors, legibility and reproducibility** first, "meaning" second. Colour alone is rarely ownable: pair it with a shape or motif (`logos-and-identity.md`).

### The 60-30-10 rule (folk)

An interior-decor rule of thumb (60% dominant, 30% secondary, 10% accent) with no traceable author, date or test; decor writers themselves call it a guideline to break. A few brand guides adopt an approximate 60:30:10 to cap colours per layout (Acolad). Use it only as a rough cap on dominance (one ground leads, one brand colour supports, one accent appears sparingly) and never cite it as research. The script notes (info) a palette spread over 5+ colours with none above 30%; a clear lead is often 50–70%.

### Harmonies (tools, not laws)

Hue offsets from the lead hue, applied in OKLCH (practitioner; definitions unsourced here): complementary 180° · analogous ±30° · triadic 120° and 240° · split-complementary 180° ± 30° · tetradic two complementary pairs. Whatever the harmony, let one hue lead. Harmony says nothing about legibility (check value separately), and no evidence links a harmony type to brand outcomes.

### Colour psychology: claims and evidence

- **Labrecque & Milne 2012** (research): in logos, blue went with competence and red with excitement; saturation and lightness strengthen those traits; colour shifted brand personality, purchase intent, likeability and familiarity (read at abstract level).
- **Elliot 2015** (research review): the field is underpowered and loosely controlled, chroma is almost ignored, and effects replicated in ~5+ labs are mostly about red in set contexts (attention, dominance, caution when achievement is at stake). He advises against bold real-world claims.
- **Fine to say**: blue tends to read as competent and red as exciting in Western marketing research; more saturated and brighter reads as more energetic; red draws attention.
- **Not to say**: fixed meanings ("purple = royalty", "green = growth"), conversion gains from a colour change, meanings that hold across cultures. Colour-meaning charts are folk.
- On a thumbnail the defensible lever is **salience**: luminance and chroma contrast against the feed and against its own ground, not a hue's "meaning".

### Value first: the greyscale test

Hue catches the eye; value (lightness) carries legibility and structure. Convert to greyscale (WCAG luminance, or OKLCH L) and check that every text/ground pair still meets its ratio (§3), the lead and the accent differ in lightness and not only in hue, and the focal point, charts and status colours still separate. This covers WCAG 1.4.1 and most colour blindness, since red-green deficient viewers keep lightness differences. The script warns when the focal area is under 25 L* from its ground, or when over 60% of the picture is mid-grey (mud when small).

### Ramps in OKLCH (or OKLab)

- **Why**: OKLCH lightness is perceptual, so equal L looks equally light across hues and contrast is predictable. HSL's lightness is not: the same +10% looks different on blue and on purple (practitioner: Evil Martians).
- **Ranges**: L 0–1 · C 0 to ~0.37 at most in sRGB and P3, the real limit set by hue and L · H 0–360 (red ~20, yellow ~90, green ~140, blue ~220, purple ~320).
- **Recipe** (proposed): (1) convert the lead colour to OKLCH; (2) use the same L stops for every hue, e.g. 0.98, 0.95, 0.90, 0.82, 0.72, 0.62, 0.52, 0.44, 0.36, 0.28, 0.20; (3) keep H fixed (a few degrees warmer toward the light end suits yellows and oranges); (4) taper C toward both ends so each step stays in sRGB, reducing chroma when out of gamut (keeps the hue) rather than clipping (shifts it), with an optional P3 override inside `@media (color-gamut: p3)`; (5) mark the brand step and record WCAG 2 ratios for every role pair (`--pairs`).
- **States**: hover or pressed ±0.1 L (practitioner).
- **No shortcut to contrast**: no fixed ΔL gives 4.5:1, and a 0.2 gap may still fail; compute it. A ground at L ≥ 0.87 usually takes black text (practitioner).
- **Video and thumbnails deliver in sRGB/Rec.709**: keep brand colours inside sRGB; P3-only chroma is lost. Tools: oklch.com, Color.js, culori, Huetone.

### Light and dark versions

Dark mode is a remapping along each ramp, not an inversion. Material's tones, as an example (practitioner; tone 0 is black, 100 white):

| Role | Light | Dark |
|---|---|---|
| Primary (also secondary, tertiary, error) | 40 | 80 |
| On primary (text on it) | 100 | 20 |
| Primary container / on container | 90 / 10 | 30 / 90 |
| Background, surface / on surface | 99 / 10 | 10 / 90 |
| Outline | 50 | 60 |

The logo keeps its true colour (logos are exempt from contrast rules) while fills and text move along the ramp. Near-black surfaces (tone ~10) rather than #000 is Material's choice; pure black is taste. WCAG 2 is least accurate for dark pairs: check APCA there (§3).

### Colour on video

- **Legal range** (standard: EBU R103): video is limited-range Y′CbCr, 8-bit luma 16–235 nominal. RGB should stay within −5% to 105% (8-bit ~5–246) and luma within −1% to 103%; errors count above 1% of the picture. It is a recommendation: the broadcaster's own spec decides.
- **4:2:0 chroma subsampling** (practitioner): most delivery codecs keep colour at a quarter of the resolution, luma at full. Saturated red text on a flat colour bleeds a pixel or two while white and blue text stay sharp. Pure red carries little luma (weight 0.2126 against green's 0.7152), so its edge lives in the blurred chroma (computed).
- **So**: coloured text in an ident, lower third or end screen gets a **luma-contrasting outline or shadow, or a luma-contrasting fill**; never hue contrast alone (red on cyan, red on green). Bigger text, a little less saturation, no tiny text over detailed motion.
- **Broadcast**: graphics within 16–235 luma, no full-intensity primaries such as #FF0000. **Online**: full saturation is allowed but softens; render a 10-second preview and inspect it at 100%.
- A guide for video lists a **video-safe** version of each brand colour: a little less chroma, inside the legal range.

### Colour blindness

- Red-green deficiency: ~8% of men and ~0.4% of women of European descent; 4–6.5% of Chinese and Japanese men (research: Birch 2012). A 2025 global review: 4.38% of men, 0.64% of women (research). Deutan types are ~75% of cases (lower-quality sources).
- **Never colour alone** (standard: WCAG 1.4.1): add a label, icon, shape, pattern or a lightness gap. Red and green can share a lightness: #FF0000 on #008000 is 1.3:1 (computed).
- **Simulate and re-check**: the script simulates deuteranopia and protanopia (Machado 2009, full severity) and warns about main colours (each ≥4% of the picture, clearly different to normal vision) that fall under ΔE 10 when simulated and are under 1.6:1 apart: separate them by value. Blue-yellow (tritan) is not checked.

## 3. Contrast

### WCAG 2.2: pass this first

| Check | AA | AAA |
|---|---|---|
| Normal text (1.4.3, 1.4.6) | 4.5:1 | 7:1 |
| Large text: ≥24 px, or ≥18.67 px (~18.5) bold | 3:1 | 4.5:1 |
| Non-text: UI parts, icons, graphics needed to understand (1.4.11) | 3:1 against neighbours | — |
| Colour as the only carrier of meaning (1.4.1, level A) | never | — |

- Ratio = (L1 + 0.05) / (L2 + 0.05), 1:1 to 21:1, with L = 0.2126 R + 0.7152 G + 0.0722 B on linearised channels (standard). **No rounding**: 4.499:1 fails 4.5:1.
- Why these numbers: 3:1 is the ISO 9241-3 / ANSI-HFES minimum; 4.5:1 makes up for the contrast loss at about 20/40 vision, 7:1 at about 20/80 (standard).
- **Exempt**: logotypes (text in a logo or brand name), incidental and decorative text. Not exempt: low contrast chosen for style that the brand guide doesn't require.
- **Text over pictures**: measure against what is really rendered behind the glyphs, including where it is busiest (standard: failure F83). The script gives each word's average ratio and its worst.
- **In a picture**, the script counts a word as large when it is ≥3.5% of the frame's height, or on any thumbnail, story, social post or poster: large wants 3:1, else 4.5:1.

### APCA: a second opinion

APCA's lightness contrast (Lc) follows perception better for dark colours and big thin type: WCAG 2 overstates contrast near black, so a 4.5:1 pair can be hard to read in dark mode (practitioner; draft).

| Lc | What it allows (px/weight; sizes assume an x-height ratio of 0.52) |
|---|---|
| 90 | preferred for body text: 18/300, 14/400; non-body 12/400 |
| 75 | minimum for body columns: 24/300, 18/400, 16/500, 14/700; non-body 15/400 |
| 60 | minimum for other content text: 48/200, 36/300, 24/400, 21/500, 18/600, 16/700 |
| 45 | large, heavy headlines (36 normal, 24 bold); fine-detail icons |
| 30 | absolute minimum for incidental text: placeholders, disabled text, copyright lines |
| 15 | minimum for non-text dividers; below it, treat as invisible |

- **Status**: APCA was the WCAG 3 candidate but left the working draft in July 2023. The April 2026 draft says the contrast method is still to be decided, and WCAG 3 is unlikely before ~2030 (practitioner: Roselli).
- **Rule**: pass WCAG 2 first. Use APCA as a second opinion for body text (Lc ≥75), dark-mode pairs and very large thin display type. Report both numbers, write down any WCAG 2 failure, and never present APCA as WCAG 3.
- The script's Lc (APCA 0.0.98G-4g) is positive for dark on light and negative for light on dark: compare its absolute value with the table.

### Worked examples (computed with the WCAG formula)

| Pair | Ratio | Verdict |
|---|---|---|
| white on #FF0000 | 4.0:1 | fails normal text; large text and graphics only |
| black on #FF0000 | 5.25:1 | passes AA |
| white on #D00000 / #C00000 | 5.7:1 / 6.5:1 | passes: darken a red before small white text goes on it |
| white on #0000FF | 8.6:1 | passes AAA |
| #FFFF00 on white | 1.07:1 | invisible |
| white on #777777 | 4.48:1 | fails |
| white on #767676 | 4.54:1 | passes: the lightest grey that holds 4.5:1 on white |

White on pure red is a thumbnail staple: at 4.0:1 it works only big and bold. Darken the red, or add a dark outline or shadow.

### Tone-gap rules of thumb

On a tone scale equal to CIELAB L* (Material's tones), contrast follows from the gap (computed): 40 on 100 = 6.5:1 · 80 on 20 = 7.7:1 · 90 on 10 = 13.3:1. A gap of ≥40 gives ≥3:1 anywhere on the scale (worst: 0 on 40 = 3.25:1). A gap of 50 gives about 4.5:1 but fails at the light end (50 on 100 = 4.48:1): **use 51 or more for normal text**. **Caveat**: these hold only for L* tones (that Material's tone is L* comes from its code and wasn't checked further), not for OKLCH L or HSL. They are for planning; the measured ratio decides.

## 4. Type and colour in a brand guide

### What published guides hold

- **Colour as named swatches**: HEX and RGB for screens, CMYK and the nearest Pantone for print (marked "nearest match, proof before printing"). Mature systems document **roles and tokens** as well as, or instead of, swatches (Material, Atlassian, Polaris).
- **Which logo colour goes on which ground**, clear space measured by a part of the logo, minimum sizes in px and mm (`logos-and-identity.md`). **Type**: the families, a fallback stack, the roles.
- **The colour pairs that may carry text** are rarely published; this skill's guides always list them (`--pairs`). **Usage ratios are rare** too.
- **Don'ts**: recolouring, stretching, rotating, outlines and effects, colours outside the palette, busy or low-contrast grounds.

| Guide | What it shows |
|---|---|
| Spotify (partner guidelines) | the green logo only on black, white or uncoloured photography, else the one-colour logo (black on light, white on dark); fallback ground #191414; the platform's sans, then Helvetica Neue, Helvetica, Arial; no colours outside the palette; high-contrast pairs; no over-saturated colours in CMYK; logo ≥70 px / 20 mm, icon ≥21 px / 6 mm; clear space half the icon's height |
| Mailchimp | a named hero colour (Cavendish Yellow) and an accent (Peppercorn); the reverse logo on dark; plenty of space around the logo; no colour values on the public page |
| Atlassian | colour by role and token: neutrals for text and secondary UI, brand colour for primary actions, a focus token; a reserved palette so one sub-brand never competes; the logo in brand blue, neutral or white; no ratios |
| Material 3 | roles mapped to tones of generated palettes, light and dark (§2) |
| Acolad | colours per layout capped at about 60:30:10 |

Take hex values from the brand's own page or kit, never from memory or a third-party blog.

### Template: a guide's Colour and Type sections

Fill it from the kit and the script; leave a cell empty rather than guess (CMYK and Pantone above all).

```markdown
## Colour
| Role | Name | HEX | RGB | OKLCH | CMYK (nearest) | Pantone (nearest, proof first) | Video-safe |
|---|---|---|---|---|---|---|---|
| Lead | | | | | | | |
| Support | | | | | | | |
| Accent | | | | | | | |
| Neutral | | | | | | | |

Shares (a guide, not a rule): ground/neutral ~ %, lead ~ %, accent ≤ %. Ramps: <role> 50 · 100 · … · 950 (brand step: …)

Pairs that may carry text (design_checks.py --pairs):
| Text | On | WCAG 2 | APCA Lc | Use (body text / large text and icons / decoration only) |

Light and dark: | Role | Light | Dark |
Logo colours:   | Ground | Logo version |
Don't: colours outside the palette · meaning carried by hue alone · saturated text on video without an outline

## Type
| Role | Family | Weight | Size | Line height | Tracking | Case |
|---|---|---|---|---|---|---|
| Display | | | | | | |
| Headline | | | | | | |
| Body | | | | | | |
| Label | | | | | | |

Scale: ratio …, base … px (screens) / … % of frame height (video, thumbnails)
Families: <name> · licence (OFL / Apache 2.0 / commercial) · source URL · fallback stack
Allowed: …   Not allowed: bold with italic · a fourth family · …
Smallest text: … px on screens; cap height ≥ … % of frame height on thumbnails and video
Languages and scripts covered: …
```

Keep a machine-readable twin as design tokens (JSON: role → value → mode), so every skill, Remotion project and Figcraft file reads one source.

## 5. Quick checks

| Check | How | Pass |
|---|---|---|
| Every word's contrast | the script per word (average and worst; needs tesseract), or the source's values | WCAG 2 AA: 4.5:1, or 3:1 large (a must) |
| Brand colour pairs | `--pairs --palette=…` | small text only on "body text" pairs (≥4.5:1); "large text, icons" needs ≥3:1 |
| APCA second opinion | the script's Lc | \|Lc\| ≥75 body, ≥60 other text, ≥45 big heavy headlines |
| Value | the sheet's greyscale tile; the value check | the main thing separates with the colour gone |
| Colour blindness | the sheet's red-green tile; collapse warnings | nothing carried by hue alone |
| On brand | `--palette`; CIEDE2000 to the nearest brand colour or one of its tints and shades | ΔE > 12 counts as off-brand; warns above 15% of a logo, banner, guide, frame or social post |
| Dominance, colourfulness | the palette's shares; Hasler–Süsstrunk M and its word | one colour leads (often 50–70%); colourfulness is context (the brand's calm or loud) |
| Thumbnail headline | the biggest word's share of frame height | ≥12%; the script warns under 12% |
| Small views | the sheet's small tiles and OCR | the words that matter survive the smallest view |
| Type system and setting | eye, or the source | ≤3 families, 2–3 weights, one ratio, every size a role; 45–75 characters; body leading 1.2–1.5, display ≤1.25; caps +5–12% |
| Video text | a 10-second preview at 100% | coloured text has a luma edge; legal range for broadcast |
| Licences | the kit | every font's licence and source written down |

## 6. Sources

- WCAG 2.2: https://www.w3.org/TR/WCAG22/ · Understanding 1.4.3: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- APCA in a Nutshell: https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html
- Roselli, WCAG 3 contrast as of April 2026: https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html
- Butterick, Practical Typography: https://practicaltypography.com/summary-of-key-rules.html · Bringhurst on measure: http://webtypography.net/2.1.2
- Tim Brown, More Meaningful Typography: https://alistapart.com/article/more-meaningful-typography/
- Material 3 type scale (Flutter): https://api.flutter.dev/flutter/material/TextTheme-class.html · colour tones: https://github.com/material-foundation/material-color-utilities (typescript/scheme/scheme.ts)
- Inter dynamic metrics: https://d.rsms.me/inter-website/v3/dynmetrics/
- OKLCH in CSS (Evil Martians): https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl
- OFL FAQ: https://openfontlicense.org/ofl-faq/
- Labrecque & Milne 2012: https://link.springer.com/doi/10.1007/s11747-010-0245-y · Elliot 2015: https://www.frontiersin.org/articles/10.3389/fpsyg.2015.00368/full
- Birch 2012, colour-vision deficiency: https://pubmed.ncbi.nlm.nih.gov/22472762/
- EBU R103: https://tech.ebu.ch/docs/r/r103v1_1.pdf · chroma subsampling: https://www.rtings.com/tv/learn/chroma-subsampling
- YouTube thumbnails: https://support.google.com/youtube/answer/72431
- Spotify design guidelines: https://developer.spotify.com/documentation/design
- Atlassian colour: https://atlassian.design/foundations/color · Mailchimp: https://mailchimp.com/about/brand-assets/
