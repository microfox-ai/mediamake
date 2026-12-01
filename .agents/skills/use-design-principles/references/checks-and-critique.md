# Checks and critique

What `scripts/design_checks.py` measures, how far to trust each number, which lines are standards and which are guesses, and how to turn the numbers and your own look into a critique that is specific and repeatable.

**Trust tags**: (standard) a published norm · (research) a study backs it · (practitioner) common professional practice · (heuristic) this skill's starting point, to calibrate on real work.

## Contents

1. [What the script measures](#1-what-the-script-measures): picture · text · colour · logo · known limits
2. [The kinds](#2-the-kinds)
3. [Gates: standards and heuristics](#3-gates-standards-and-heuristics)
4. [Calibrating on a brand's approved work](#4-calibrating-on-a-brands-approved-work)
5. [The tiers](#5-the-tiers)
6. [Writing the critique](#6-writing-the-critique)
7. [The rubric](#7-the-rubric)
8. [Designs made in code](#8-designs-made-in-code)
9. [Worked example](#9-worked-example) · 10. [Sources](#10-sources)

## 1. What the script measures

- **Input**: images or a folder (`.png`, `.jpg`, `.jpeg`, `.webp`; not recursive). A transparent picture is laid on white, or on near-black for `--kind=logo`. Each check works at a fixed reduced width (named below), so numbers don't depend on resolution.
- **Options**: `--kind` (section 2); `--palette` (a hex list, or a JSON file from which every `#RGB`, `#RRGGBB` or `#RRGGBBAA` string is collected, alpha dropped; the `#` is required); `--out`; `--no-ocr`; `--ocr-lang` (default `eng`, e.g. `eng+hin+tel`); `--json`; `--pairs`.
- **Output**: `<image>.checks.json` (keys `value`, `focus`, `balance`, `clutter`, `palette`, `colourblind`, `zones` with the `words` under each, `brand`, `logo`, `ocr_full`, `text_contrast` with each word's `box`, `small` with a cropped view's `crop`, `shows` and `words_cut`, `flags`) and `<image>.sheet.jpg`: thirds with covered zones (red), safe area (green), what each cropped view keeps (orange) and the top 3 saliency peaks (yellow); greyscale; squint (blur about 1.2% of the width); heat map; deuteranopia; the logo tiles; the small views; the palette by share.
- **Flags**: *warn* asks the critique to look, *info* is context. No flag fails a design by itself; section 3 says which ones are gates.

### Picture checks

| Check | What it computes | Principle | Trust | Flag and threshold | When it flags |
|---|---|---|---|---|---|
| value | CIE L* at 400 px wide. `spread` = p95 − p5. `mid_grey_share` = pixels with 35 < L* < 65. `figure_ground` = L* distance from the most salient 10% of pixels (their 10th or 90th percentile, whichever is further) to the median of the least salient half | contrast, figure/ground, hierarchy | medium; no published line (research) | warn `figure_ground` < 25; warn `mid_grey_share` > 0.6; `spread` reported only (look when under ~40) | read the greyscale tile. If the subject melts into its ground, move one of them in value (darker ground, rim light, plate): a hue change won't fix it |
| focus | saliency at 160 px wide: 0.6 × frequency-tuned (Achanta 2009: lightly blurred Lab against the picture's mean colour) + 0.4 × spectral residual (Hou & Zhang 2007: what stands out from the spectrum's local average), each scaled 0–1, then blurred. Up to 4 `peaks`, each clearing a circle 24% of the width, so one long headline counts as one place. `rivals` = later peaks ≥ 0.85 of the first. `top10_share` = weight held by the top 10% of pixels. `focal_point` = the thirds cell of the first peak | emphasis, movement | low: bottom-up models built for photos transfer poorly to designs, miss faces and meaning, over-weight text edges and texture (research) | info only, never for logo or guide: 1 rival; 2+ rivals; `top10_share` < 0.15 (not banner) | open the heat map first and name what each peak sits on. Real rivals: rank them, quieten all but one. No peak on something that plainly leads (a face, a bold shape beside text) is the model's miss, not the design's |
| balance | centre of the saliency weight. `offset` = its distance from the frame centre over the half-diagonal (0 centred, 1 a corner); `left_share`, `top_share` | balance | low-medium; asymmetry is often intended (research) | info `offset` > 0.45 | report only, unless it contradicts the brief; check the empty side is empty on purpose |
| clutter | Sobel edges at 480 px wide on perceptual lightness (L* ÷ 100), so busy darks count as busy; an edge is magnitude > 0.08. `edge_density` = share of edge pixels. `quiet_share` = share of tiles (a 32 × 18 grid) with lightness s.d. < 0.025 and under 2% edges | white space, simplicity | medium, relative not absolute; edge density is the crude cousin of feature congestion (research) | warn `edge_density` > 0.22; info `quiet_share` < 0.08 (thumbnail, social, story, reel, poster, pin, dribbble, frame) | give the subject a quiet field: blur, darken or simplify behind it, a plate, fewer props |
| covered zones | thumbnail, social, story and reel: saliency weight inside each zone, the zone's area, `ratio` = weight ÷ area; `words` = the words read (confidence ≥ 75) whose box centre is in the zone | hierarchy | zones (practitioner, third-party); weight is a proxy, words are OCR's | warn naming every word under a zone; else warn when `weight_share` ≥ 0.04 and `ratio` > 1.5 | move anything that matters out; no words or faces under the badge, the counter or the app's bars |
| cropped views | social, reel, pin, dribbble: the part of the picture a view shows (`crop`, `shows`: the profile grid's 3:4, a scheduler's 4:5, a pin cut to 2:3, Dribbble's 4:3 thumbnail). `words_cut` = words read (confidence ≥ 75) whose box leaves it, 2 px of slack | hierarchy | the crops (third-party; sizes inference) | warn naming the words cut; info with the size the view shows | move words, faces and logos inside the orange box |
| minimum width | dribbble: the picture's width | platform spec | official | warn under 1600 px | export the shot at 1600 px wide or more (1600×1200, 3200×2400) |
| safe area | banner: weight and detail (L* edge) shares outside the centred box, as numbers. The flags use OCR word boxes and the strongest peak | hierarchy | the box (practitioner, consistent across guides) | warn when an OCR word's centre is outside; warn when the first peak is outside | logo, name, tagline and faces inside the green box; outside is bleed. Words OCR can't read aren't checked: look |

### Text checks (need `tesseract`)

| Check | What it computes | Principle | Trust | Flag and threshold | When it flags |
|---|---|---|---|---|---|
| words read | Tesseract twice, as scattered text (`--psm 11`) and as one block (`--psm 6`), in the `--ocr-lang` languages, on the picture enlarged to about 1600 px wide; every word either mode finds is kept, the higher confidence winning. Keeps words of 3+ letters, any digits, and two-letter words in all caps or digits read at confidence ≥ 70; nothing under confidence 50. The reference set for the small views is the words read at ≥ 75 | legibility | medium-low | none; `ocr_full` lists them | compare with the intended words yourself: OCR is not a spell check, and a miss is not a misspelling |
| small sizes | the picture resized (Lanczos) to each view width. At views ≥ 100 px, OCR again after enlarging ×round(1000 ÷ width): as a screen shows it, and above Tesseract's pixel floor (accuracy falls below ~10 px x-height; 20–30 px is ideal, research). `words_read`, `words_lost` | hierarchy, legibility | medium-low: OCR is stricter than people | warn for words lost at views ≥ 240 px wide; info below 240 px | look at that tile. You can't read it either: bigger, heavier, more contrast, fewer words. You can: note the OCR miss and move on |
| text contrast | per word: its box padded by a quarter of its height, split in two by Otsu on luminance; the ground is the group touching the padded box's border most. Medians give text and ground: `wcag`, `apca_lc`. `wcag_worst` = text against the 10% of ground pixels nearest it in lightness, leaving out a 2 px band round the strokes (antialiasing). Ratios floored to 2 decimals (4.499 shows 4.49) | contrast, legibility | lines (standard); measurement medium from OCR boxes, high from source boxes | words ≥ 3.5% of frame height count as large, and so does every word on thumbnail, story, reel, social, poster, pin and dribbble: warn < 3:1. Other words: warn < 4.5:1. Info on those kinds for a word between 3:1 and 4.5:1 (seen small: 4.5:1+, 7:1 for the headline). Info when only `wcag_worst` misses | a plate, outline, shadow or scrim behind the word, or a colour pair from `--pairs` that may carry text |
| headline size | thumbnail only: the biggest word read, as a share of frame height | hierarchy | heuristic | warn < 12% (about 86 px on 720) | a bigger, shorter headline: 1–4 words |

OCR's blind spots (research, and seen in tests):
- Only the `--ocr-lang` languages are read, and only those installed (`tesseract --list-langs`). Tesseract skips a missing one with a warning the script doesn't show, so words in that script go unread. Non-Latin scripts read less reliably than English: trust the tile over the word list.
- One-letter words never count; two-letter words only in caps or digits at confidence ≥ 70. A lowercase "go" or a single "I" goes unmeasured.
- Each word is kept once: a repeated word gets one box, the best-read one.
- Script, outlined, 3-D, distressed or AI-drawn lettering is often unread even at full size. Then `ocr_full` is empty and every text check is silent: silence is not a pass.
- JPEG artefacts hurt it; give PNG.
- OCR is stricter than people at small sizes: hence warn only from 240 px, info below. Captions under about 5% of the frame height are often lost at 246 px; before calling a loss a *must*, confirm it on the tile.
- APCA's sign is polarity (negative = light text on dark): use its size.

### Colour checks

| Check | What it computes | Principle | Trust | Flag and threshold | When it flags |
|---|---|---|---|---|---|
| palette | at 200 px wide (pixels with alpha > 0.5 only): k-means++ with k = 6 in CIE Lab, fixed seed; clusters within ΔE00 6 merged; the share of each. `colourfulness` = Hasler & Süsstrunk 2003 (spread plus 0.3 × mean of the red-green and yellow-blue opponent channels), on the drawing only for a transparent picture; its word is the nearest anchor (0/15/33/45/59/82/109, split at the midpoints) | proportion, unity | high on flat art, low on photos and gradients; colourfulness validated (research) | info when the lead colour is under 30% and there are 5+ colours (not logo) | give one colour the lead (often 50–70%, practitioner); the rest support and accent |
| brand distance | with `--palette`: each palette colour against the brand colours and their tints and shades (20/40/60/80% towards white or black); `nearest` names the step, e.g. "#hex tint 40%"; `base` is true when it is the exact brand colour; `delta_e` = CIEDE2000; `off_brand_share` = share of colours with ΔE > 12 | unity | ΔE maths (standard); the 12 line (heuristic, loose) | warn `off_brand_share` > 0.15 for logo, banner, guide, frame, social (photos in thumbnails, posters and stories bring their own colours). Logo and guide: info for a colour of ≥ 5% that sits 3–12 ΔE from an exact brand colour (a flat fill should be ≤ 2) | read each `delta_e` for flat fills (section 3) and snap fills to the brand's hex; gradients and glows explain some drift. A black or white in the palette covers nearly every grey, so neutrals never count as off-brand |
| colour blindness | pairs of main colours (≥ 4% share), skipping two near-blacks (L* < 20) and pairs already close (ΔE < 20). Simulates deuteranopia and protanopia (Machado 2009, full severity, linear RGB). Tritanopia is not checked | contrast, accessibility | high for dichromacy, approximate for any one person (research) | warn when the simulated ΔE < 10 and the pair's WCAG ratio < 1.6 | separate the pair by lightness, and add a shape or label so colour isn't the only signal |
| pairs | `--pairs`: every ordered pair of brand colours, WCAG ratio (floored) and APCA Lc; `use` from WCAG: ≥ 4.5 body text, ≥ 3 large text and icons, else decoration only; "(APCA weak: test it)" added when WCAG ≥ 3 but the size of Lc < 45 | contrast, accessibility | standard | a table, no flags | a weak pair (near-black on a saturated red: 4:1 in WCAG at about Lc 33) is for icons or short display words only; test it at size. For text people must read, take the stricter |

### Logo tests (`--kind=logo`)

| Check | What it computes | Principle | Trust | Flag and threshold | When it flags |
|---|---|---|---|---|---|
| one colour, reverse | silhouette from alpha (an opaque file: distance from the border's median colour), cut hard at 0.5, no glow or gradient, centred in a square 10% larger. Tiles: black, reversed, colour on dark, colour on light; 16/32/48 px on a light and a dark tab, in hard pixels; 98 px as a circle on both | simplicity, scalability | the tests (practitioner) | tiles only | read every tile: does it still say the brand in one flat colour, and at 16 px? |
| detail at 16 px | `detail_kept_16px`: correlation of the 64 px one-colour mark with its 64 → 16 → 64 round trip | simplicity | heuristic | warn < 0.8 | a favicon redraw: less detail, thicker strokes, the symbol alone (see Known limits) |
| thin strokes | `edge_share_64px`: share of the mark's pixels on its outline at 64 px | simplicity | heuristic | warn > 0.55 | heavier strokes, or a separate small-size version |
| inner drawing | `inner_drawing`: share of the coloured mark's edges that lie inside its silhouette (facets, overlaps, letters drawn only by colour) | simplicity | heuristic | warn > 0.2 | a one-colour version with gaps or lines that carry the structure (stamps, embossing, watermarks, one-colour print) |
| profile circle | `circle_cut`: share of the mark outside the circle inscribed in its square crop (the 98 px profile picture shows a circle) | scalability | practitioner | warn > 2%; info only for a wide lockup | shrink the mark inside the circle (10–15% padding, practitioner), or use the symbol alone for the avatar |
| wide lockup | aspect > 2.2 | scalability | practitioner | info | a stacked lockup or the symbol alone for square places |

- The square crop already has a 5% margin each side, so `circle_cut` says what a centred, tightly cropped avatar would lose; a looser upload loses less. A wide lockup fits the circle as a thin sliver (a cut near 0%): too small to read, which the wide-lockup note covers.
- Give a transparent PNG. For an opaque file, "colour on dark" is just the picture on its own ground, not a reverse test.

### Known limits

- `detail_kept_16px` is one number for the whole mark: a bold symbol can carry it while a wordmark beside it turns to mush. Read the 16 and 32 px tiles.
- The 9:16 zones are Meta's figures (third-party, from its ad guides); TikTok's and YouTube's right-hand button rail is wider than `reel`'s 6% side strip (about 150 px in the organic box, inference): check it by eye. The carousel counter's box is an estimate (no source measures it), and it shows only on a carousel.
- A cropped view's words come from OCR at full size: a word OCR can't read isn't checked against the crop. Look at the orange box.
- The saliency model can miss a bold shape next to text, putting every peak on the words. When the heat map ignores what plainly leads, trust your eye.

## 2. The kinds

| `--kind` | Views (px wide) | Zones | Also |
|---|---|---|---|
| thumbnail | 360 desktop home / search, 246 phone home / search, 168 desktop sidebar | duration badge: right 18%, bottom 16% | every word counts as large text; headline-size flag |
| banner | 400 phone (the safe-area crop), 1280 desktop strip (full width at the safe area's height), 640 TV (the whole canvas) | safe area: centred 60.4% × 29.4% (1546 × 423 of 2560 × 1440) | words and the first peak checked against it; a word outside it shows as lost at the phone view; no spread-thin flag |
| social | 393 feed; 393 API 4:5 (a picture taller than 4:5 only: what a scheduler posts); 130 profile grid, the centre 3:4 | carousel counter (1/N): right 15%, top 9% (an estimate) | every word counts as large; words outside the 3:4 crop flagged |
| story | 393 phone, 120 small preview | top bar 0–14%; reply bar 80–100%; 6% each side between them | every word counts as large |
| reel | 393 phone; 130 profile grid, the cover's centre 3:4 (1080×1440 of 1080×1920) | top bar 0–14%; caption and buttons 65–100%; 6% each side between them | every word counts as large; words outside the cover's 3:4 crop flagged |
| pin | 185 two-column feed, cut to 2:3 when taller; 393 close-up | none | every word counts as large; words a long pin loses in the feed flagged |
| dribbble | 393 and an eighth of the width, both the centre 4:3 (the feed thumbnail) | none | every word counts as large; under 1600 px wide flagged; words outside the 4:3 flagged |
| frame | 640 phone landscape, 320 small player | none | |
| poster | 360 feed, 150 thumbnail | none | every word counts as large |
| guide | 960 laptop, 375 phone | none | no saliency flags |
| logo | 16 favicon, 32 tab @2x, 48 icon, 98 avatar | none | logo tests; no OCR; no saliency flags; a transparent mark sits on near-black for the picture checks |
| any (default) | a quarter and an eighth of the width | none | |

- Views at or above the image's width are skipped; OCR runs only at views ≥ 100 px.
- YouTube publishes no thumbnail display sizes; the three views are third-party measurements, and they conflict (practitioner).
- Instagram publishes no organic Story or Reel zones (official); `story` and `reel` use Meta's ad figures (third-party, checked 2026-12), the strictest common numbers. Shorts and TikTok: use `reel`.
- A view's crop is centred. Instagram's grid crop can be moved after posting (Adjust preview) and Dribbble's thumbnail chosen by hand: the centre is the default, not the only choice.
- Phone views are 393 px wide (a standard iPhone in points), the grid tile 130 and a two-column pin 185 (inference); `layout-and-small-sizes.md` § 5 turns them into text-size floors.

## 3. Gates: standards and heuristics

**Standards** (a fail is a *must*):
- WCAG 2.2 SC 1.4.3 (AA): 4.5:1 for text, 3:1 for large text (≥ 24 CSS px, or about 18.7 px bold). SC 1.4.6 (AAA): 7:1 and 4.5:1. Ratios are compared unrounded; the script floors to two decimals (4.499 shows 4.49), so a shown 4.50 really passes. (standard)
- SC 1.4.11: 3:1 for icons and graphics needed to understand the picture. SC 1.4.1: colour is never the only signal. (standard)
- Logos and brand names are exempt from 1.4.3; still report them. (standard)
- APCA (a draft, not a W3C Recommendation): Lc 90 preferred for body text, 75 body minimum, 60 medium text (> 24 px), 45 large text (> 36 px, where display headlines fall), 30 spot text, 15 near invisible. (research)
- ΔE00 ≈ 1 is one just-noticeable difference. Brand fills: ≤ 1 strict, ≤ 2 flat vector fills, ≤ 5 photo or AI regions (3.6–5 reported for brand signage). (standard / research)
- Platform safe areas and covered zones. (practitioner where the platform publishes none)

On thumbnail, story, reel, social, poster, pin and dribbble the gate is 3:1 for every word, with an info note under 4.5:1. That is the floor: seen at 168–360 px wide, a headline wants 7:1 or more and any other word that must be read 4.5:1 (heuristic, from the research).

**Heuristics** (a flag means look, then calibrate): figure/ground 25 L* · mid-grey 60% · edges 22% · quiet 8% · balance offset 0.45 · rivals at 0.85 · spread thin 15% · off-brand ΔE 12 over 15% · brand drift 3–12 ΔE at 5% (logo, guide) · colour-blind ΔE 10 with ratio 1.6 · covered zone: any word under it, or 4% of the weight at 1.5× its area · headline 12% of height · words lost warn from 240 px · logo 0.8 / 0.55 / 0.2, circle 2%, aspect 2.2. No published pass/fail line exists for value range, white space, clutter, balance or colourfulness (research).

## 4. Calibrating on a brand's approved work

The heuristics are generic; a brand's finals set its normal (research proposes p10–p90 of approved work):

1. Gather 10–30 approved finals of one kind, and any rejected ones. Never mix kinds.
2. Run them as a folder with the same `--kind`, `--palette` and `--out`.
3. Take the 10th and 90th percentile of each number. Outside that range is the brand's flag.

```bash
uv run --with numpy python - <<'EOF'
import json, glob, numpy as np
rows = [json.load(open(p)) for p in glob.glob("<out>/*.checks.json")]
pick = {"figure_ground": lambda r: r["value"]["figure_ground"], "mid_grey": lambda r: r["value"]["mid_grey_share"],
        "edge_density": lambda r: r["clutter"]["edge_density"], "quiet_share": lambda r: r["clutter"]["quiet_share"],
        "colourfulness": lambda r: r["palette"]["colourfulness"], "top10_share": lambda r: r["focus"]["top10_share"]}
for k, f in pick.items():
    v = [f(r) for r in rows]
    print(f"{k:14} p10 {np.percentile(v, 10):6.2f}   p90 {np.percentile(v, 90):6.2f}   n={len(v)}")
EOF
```

- A number that separates approved from rejected is worth gating for that brand; one that doesn't, ignore for it.
- Write the ranges into the brand's guide or notes with the date and the skill's version; run again when the brand's style moves.
- Never calibrate a standard: 4.5:1 stays 4.5:1 whatever the brand did before.

## 5. The tiers

From the research's pipeline: cheap deterministic checks on everything, the judgement only where it pays.

| Tier | Runs on | What | Outcome |
|---|---|---|---|
| 0 | every image, every sampled frame | standard or binary checks: text contrast, the words against the intended string, safe area and covered zones, brand ΔE on flat fills, colour-blind collapses | hard gate: a *must* |
| 1 | every image | soft numbers against the brand's range: small-size OCR, value, squint, saliency, clutter, colourfulness, balance | flags for the critique |
| 2 | only candidates that pass Tier 0 | your critique, one principle at a time, grounded in Tiers 0–1 (section 6) | findings, scores, a pick between pairs |
| 3 | the person | concept and story, tone, brand voice, whether a break is on purpose, the final pick, and any fail no number supports | decisions |

Motion: sample stills at 1–2 fps plus scene changes, check the frames with text, and report the worst frame per text block with its time.

## 6. Writing the critique

You are the judge here, so the research on model judges (VLM-as-judge) applies to you.

- **One principle at a time**, scored against the anchors in section 7. Per-principle prompts with anchors work better than one overall score; asked for the whole, models spread one flaw's blame across several principles (Haraguchi 2024; PRISM 2026). (research)
- **The numbers are authoritative** for what they measure (contrast per word, colours, ΔE, what OCR read, the zones): quote them, never re-estimate by eye. Judge what numbers can't: meaning, mood, what should lead, brand feel. Grounding a judge in an element list with boxes raised its agreement with people (Agentic-DRS 2025). (research)
- **Every finding names its principle and its place**: a region ("the tagline, right of the logo") or a box `[x, y, w, h]` in the image's pixels (OCR words carry a `box`). Drop any comment with no place or no principle. Box-tied critiques were the most useful (UICrit 2024). (research)
- **Look at a crop** of each flagged region, not only the whole frame.
- **Comparing options**: pairs, A against B and then B against A, on the principles that decide; a win counts only when both orders agree, a split is a tie. Never rank many at once: pairwise agrees with people best, batch ranking hallucinates most (MLLM-as-a-Judge 2024). (research)
- **Several looks when it matters** (a pick between finalists, a score that gates): 3–5 independent passes, then the average or the majority (Haraguchi used 5). (research)
- **Exemplars**: put an approved and a rejected piece of the same kind beside the candidate when the brand has them (Agentic-DRS; UICrit's few-shot). (research)

What models, you included, do badly; measure these, or say they weren't measured (research):
- spelling of stylised text: check OCR against the intended string;
- 1–6 px misalignment and uneven gaps: boxes from the source;
- whether shapes touch or cross when close: line-crossing accuracy was roughly 41–76% ("VLMs are blind", 2024);
- exact colours and contrast ratios;
- one small injected flaw: smaller models barely moved, GPT-4o spread the drop across principles (PRISM 2026);
- tiny differences between near-identical variants: pixel heuristics beat GPT-4o there (Haraguchi 2024).

The numbers (research): on about 700 banners, GPT-4o correlated with people at 0.60 alignment, 0.78 overlap, 0.67 white space, against 0.31 / 0.48 / 0.23 for pixel heuristics (Haraguchi 2024). Grounding plus retrieved exemplars raised it to 0.72 / 0.83 / 0.75 (Agentic-DRS 2025). GPT-4o's boxes overlapped the true region at IoU about 0.52–0.55 (PRISM). Good, not exact: that is why the numbers lead.

## 7. The rubric

Score each principle 1–10 against these anchors (scale after Haraguchi: 10 flawless, 7 mediocre, 4 obvious shortcomings, 1–2 very poor). A failed standard gate caps that principle at 3 (heuristic). Keep the rubric's version with the scores.

| Principle | 1–3 | 4–6 | 7–8 | 9–10 |
|---|---|---|---|---|
| Hierarchy | no ranking: one size everywhere, or the wrong thing biggest | a ranking, but levels blur; 4+ sizes | 2–3 clear levels in reading order | the order reads in a glance at the smallest view |
| Emphasis | nothing leads, or decoration leads | the right thing leads, a rival pulls nearly as hard | one clear lead, minor competition | one unmistakable lead, and it is the brief's one thing |
| Contrast | text fails WCAG; the subject melts in greyscale | passes on average, dips on busy ground; weak value split | passes everywhere; separation by value first | strong value split, plus deliberate contrast of size, weight and colour |
| White space | no quiet anywhere; things jammed to the edges | some room, left over rather than chosen | the subject has a quiet field; even margins | the space is a shape of its own and carries the focus |
| Proximity · alignment | scattered; near-misses everywhere | mostly aligned, a few near-misses, uneven gaps | shared edges; inner gaps smaller than outer | one grid, every edge on purpose |
| Balance | lopsided by accident; one side empty for no reason | roughly even but static, or slightly tipped | balanced, symmetric or with a clear counterweight | the balance serves the mood (calm or tension) on purpose |
| Proportion · scale | sizes arbitrary; colours in even shares | some relation; the lead colour unclear | sizes follow a scale; one lead colour | ratios hold across the piece and the set |
| Repetition · rhythm | nothing repeats; each part its own style | some devices repeat, some drift (radius, treatment) | consistent devices at a steady interval | the repetition sets the pace and ties the set together |
| Movement | the eye wanders or leaves the frame | a path, but it stalls or doubles back | lead, then support, then the action | gaze, lines and placement steer the eye in order |
| Unity · harmony | off-brand colour or type; parts from different worlds | mostly on brand; one element foreign | one system, with life in it | unmistakably this brand, and fresh |
| Legibility · accessibility | key words lost at the main view; colour the only signal | reads at full size, lost small | reads at the main view; passes the colour-blind check | reads at the smallest view, for everyone |

## 8. Designs made in code

When the design came from Remotion, Figcraft or HTML, the truth is in the source: read it instead of detecting it (research: text detection is the biggest error source in every text check).

- **Text and boxes**: Remotion's props and layout (`measureText` from `@remotion/layout-utils` for a box); Figcraft's `inspect_document` or `get_node` (absoluteBounds, fills, characters); HTML's `getBoundingClientRect()` and `getComputedStyle()`. Spelling becomes a string compare, not OCR.
- **Contrast**: the text's exact colour against the pixels really behind its box. Render the frame with the text hidden, sample the box plus a few px, and use the pixel nearest the text in lightness, not the mean: an average over a busy image hides the failure WCAG names (F83).
- **Glyph mask**: render the text layer alone on transparent for an exact stroke mask.
- **Alignment and spacing**: compare every box's edges and centres; anything 1–6 px off a neighbour is a near-miss, to fix or make clearly intentional. Inner gaps smaller than outer gaps.
- **Safe areas**: the box inside the rectangle, exactly; no weight proxy needed.
- **Brand colours**: the hex in the code against the brand's list; ΔE 0 for flat fills.

Still run the script on the render: photos, generated art and effects (glow, blur, blend modes) change what reaches the eye.

## 9. Worked example

An invented thumbnail checked with `--kind=thumbnail --palette=<the brand's colours.json>` (every number made up):

```
cover.png · thumbnail · 1280×720
  value   figure/ground 21.4 L*, spread 49.0 (p5 21.0 → p95 70.0), mid-grey 63%
  focus   middle centre, top-10% holds 24% of the weight, rivals 2
  clutter edges 25%, quiet space 6%
  colour  51.2 (averagely colourful): #3b302b 29%, #7c6a5d 24%, #c4402f 15%, #3a6b45 12%, #e9e3d8 9%
  small   desktop home / search 360 px: read 1, lost 2
  ocr     BROKE EVERYTHING AGAIN
  text    "BROKE" #e9e3d8 on #7c6a5d: 2.7:1 (worst 1.8:1), APCA Lc -45.1, 8.4% of the height
  WARN  [contrast] What draws the eye is only 21.4 L* from its ground. …
  WARN  [contrast] 63% of the picture is mid-grey in value: it may read as mud when small.
  INFO  [emphasis] 3 places pull about as hard as each other: check the heat map. …
  WARN  [hierarchy] The biggest words read ("BROKE") are 8.4% of the frame's height: …
  WARN  [contrast] "BROKE": #e9e3d8 on #7c6a5d is 2.7:1 (APCA Lc -45.1); large text wants 3.0:1 or more.
  WARN  [white space] Busy: 25% of the picture is edges. …
  WARN  [contrast] #c4402f and #3a6b45 look alike with deuteranopia (ΔE 52.3 → 7.9) …
  WARN  [hierarchy] At 360 px (desktop home / search) OCR loses: again, everything. …
```

Reading it:
1. **Gates first**: 2.7:1 fails even the 3:1 floor, and the words lost at the main view carry the title. Two *musts*.
2. **Group by cause**: low figure/ground, 63% mid-grey, the contrast fail and the OCR loss share one cause, light beige on a busy mid-brown. One fix (a dark plate, or a darker ground) can clear four flags.
3. **Check info flags on the sheet**: the heat map's three peaks sit on the headline, a red arrow and the face. A real three-way split, so emphasis is a *should*.
4. **The colour-blind pair**: the red arrow points at a green prop. The arrow still works by shape, so it is a *could*, unless colour alone carries meaning.
5. **Leave to the person**: whether the face's expression sells the title.

```markdown
# cover · critique 1

**Works**: the face, big and close in the right third; a three-word title.

| # | Severity | Principle | Where | What's wrong | Fix |
|---|---|---|---|---|---|
| 1 | must | contrast | headline, top left [64, 70, 610, 108] | #e9e3d8 on #7c6a5d is 2.7:1, dips to 1.8:1 on the texture | a near-black plate behind it, or darken the ground under it to L* ≤ 25 (aim for 7:1) |
| 2 | must | hierarchy | headline | 8.4% of the height; "again" and "everything" lost at 360 px | two words at 14% or more: cut "again" |
| 3 | should | emphasis | arrow, centre | headline, arrow and face pull equally | drop the arrow or make it a small accent; the face leads, the headline second |
| 4 | should | white space | the background | 25% edges, 6% quiet | blur and darken it so the face has a quiet field |
| 5 | could | contrast | arrow on the green prop | red and green collapse for red-green colour blindness | a white edge on the arrow so it separates by value |
```

## 10. Sources

- W3C, Understanding SC 1.4.3 Contrast (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- APCA introduction (Myndex): https://github.com/Myndex/apca-introduction
- Colour difference, ΔE and JND: https://en.wikipedia.org/wiki/Color_difference
- Hasler & Süsstrunk 2003, colourfulness: https://infoscience.epfl.ch/record/33994
- Rosenholtz, Li & Nakano 2007, visual clutter: https://dspace.mit.edu/handle/1721.1/37593
- Bylinskii et al. 2017, importance in graphic designs: https://ar5iv.labs.arxiv.org/html/1708.02660
- Fosco et al. 2020, UMSI: https://arxiv.org/abs/2008.02912
- DaltonLens, colour-blindness simulations compared: https://nbviewer.jupyter.org/github/DaltonLens/daltonlens.org/blob/master/_notebooks/2021-10-21-Understanding-Color-Blindness-Simulations.ipynb
- Tesseract image-quality guidance (EasyRPA): https://docs.easyrpa.eu/help/docs/Data-Analyst-Guide/OCR-Tuning-Guide/Evaluating-and-Enhancing-Image-Quality-for-OCR
- YouTube Help, channel branding: https://support.google.com/youtube/answer/10456525
- Haraguchi et al. 2024, GPT-4o as a design judge: https://arxiv.org/html/2410.08885
- Agentic-DRS 2025: https://arxiv.org/html/2508.10745v2
- PRISM 2026: https://arxiv.org/html/2606.00592
- MLLM-as-a-Judge 2024: https://arxiv.org/abs/2402.04788
- Vision language models are blind 2024: https://arxiv.org/abs/2407.06581
- UICrit 2024: https://arxiv.org/abs/2407.08850
