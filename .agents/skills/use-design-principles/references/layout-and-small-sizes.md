# Layout and small sizes

A lookup for laying something out and for judging whether it reads at the size people see it.
Trust tags: **(official)** a platform's own docs or a published standard · **(research)** a
peer-reviewed or controlled study · **(practitioner)** a design-system convention or a creator or
industry analysis · **(folk)** widely repeated, weak or no evidence · **(inference)** arithmetic on
sourced numbers, not a source's own claim.

## Contents

- [Fast path](#fast-path)
- §1 [Grids, margins and safe zones](#1-grids-margins-and-safe-zones)
- §2 [Spacing and alignment](#2-spacing-and-alignment): the scale, inner ≤ outer, optical alignment
- §3 [Hierarchy and scanning](#3-hierarchy-and-scanning): F and Z, how many levels, the blur test
- §4 [Folk vs evidence](#4-folk-vs-evidence): golden ratio, rule of thirds
- §5 [Small sizes and feeds](#5-small-sizes-and-feeds): view sizes, glance test, words, badge, 9:16, feeds and grids, words in a post
- §6 [Clutter and complexity](#6-clutter-and-complexity) · §7 [Balance and visual weight](#7-balance-and-visual-weight)
- §8 [Platform table](#8-platform-table) · [Sources](#sources)

## Fast path

**Laying it out**
1. Look up the format in the platform table (§8): canvas, safe area, covered zones, view sizes.
2. Set margins and one spacing scale (§1, §2). Inner gaps stay smaller than outer gaps.
3. Rank it: one focal point, at most 3 sizes, at most 2 large things (§3).
4. Size the words for the smallest view, not the master (§5).

**Checking it**
1. View it at 9%, 13%, 19% and 28% of a 1280 master, and at full size (§5).
2. Blur it (5/10/20 px on a ~1280 design): does the intended thing stay the strongest blob? (§3)
3. Glance test: show it for under a second at feed size, then ask what it was about (§5).
4. Clutter against references of the same kind (§6); weight you didn't intend (§7).
5. Nothing important under a covered zone or outside a safe area (§8).

## 1. Grids, margins and safe zones

A grid keeps a design consistent; it doesn't make it beautiful. Safe zones are hard constraints:
they beat any grid, ratio or taste (every format's in §8, the 9:16 detail in §5).

| Grid | What it is | Use it for |
|---|---|---|
| Column | vertical columns with fixed margins and gutters | posters, social posts, banners, OG images; a 2-column split or thirds is enough for a thumbnail |
| Modular | columns × rows of fields (Müller-Brockmann: 8 to 32 fields) | brand guide pages, any layout with many levels |
| Baseline | horizontal lines a fixed step apart that type sits on | guide pages, anything with body text |

- **Müller-Brockmann** (practitioner, canon): a field is a whole number of text lines deep; the vertical
  gap between fields is 1, 2 or more lines, the horizontal gap follows type and picture sizes. Count
  gutters in baseline units, not loose pixels.
- **Material** (practitioner): most measures on an 8dp grid, icons, type and fine parts on 4dp, a 4dp
  baseline. Margins 16dp compact, 24dp medium and expanded; 24dp gutters from 600dp (M2).
- **Where a grid pays off**: guide pages carry many levels, so a modular grid matters there. A
  thumbnail or poster carries 1–3 elements: the grid's job is consistent margins, not modular
  placement. A 12-column grid on a thumbnail is overkill.

**Margins on big canvases seen small** (no study gives a white-space number; these are starting points):
- **Thumbnail 1280×720** (inference): an 8 px base, outer margins 48–64 px (≈4–5% of the width,
  ≈7–9% of the short side). ×3 on a 3840×2160 master.
- **Social posts and posters**: 6–8% of the short side, 65–86 px on 1080 (this skill's default, no
  source; Meta's 6% side inset for ads sits in the same range).
- **End screens** (inference): at least 5% from every edge. YouTube gives no margin.

## 2. Spacing and alignment

**One scale on 4 or 8** (practitioner): 4, 8, 12, 16, 24, 32, 48, 64, 96. Every gap comes from it.

- **Scale it up for big canvases seen small** (inference): 16 / 24 / 32 / 48 / 64 / 96 px on 1280×720 or
  1080×1920. A 4 px gap on a 1280-wide thumbnail is ~0.5 px at 168 px wide: it vanishes. The smallest
  gap that must still separate two groups at feed size is **≥32 px on a 1280 master** (≈4 px at the
  sidebar), ≥96 px on 3840.
- **Inner ≤ outer** (the rule: practitioner; the grouping behind it: research, Gestalt proximity).
  Things close together read as one group even when they differ in colour, shape or size, so the
  space inside a group stays smaller than the space between groups. Aim for outer ≈1.5–2× inner (a
  heuristic). A heading sits closer to its own content than to what is above it.
- **Enclosure last** (NN/g): a plate, box or border only when spacing alone fails to group.

**Optical vs mathematical alignment**: centre what the eye sees, not the bounding box.

| Case | Do | Trust |
|---|---|---|
| Play triangle or arrow in a circle or button | shift it toward its point, or centre its centroid, not its box | practitioner (sourced) |
| Pointed or round shapes beside squares | draw them slightly larger to look the same size | practitioner (sourced) |
| A logo in a frame or avatar | centre by its ink mass, not its box | practitioner |
| A block centred vertically in a frame | sit it slightly above the true centre | folk (standard teaching, unsourced) |
| Round letters (O, S) at baseline and cap height | let them overshoot slightly | standard type teaching, unsourced here |

No pixel correction fits every shape: nudge by eye, then check at the view size. Don't trust the eye
for 1–6 px misalignments; when the design comes from code, read the real boxes from the source.

## 3. Hierarchy and scanning

**What eye-tracking supports** (NN/g, Pernice 2017, research):
- **The F-pattern is a failure mode, not a template.** It appears only when three things hold: a wall
  of barely formatted text, a reader who wants to be efficient, and a reader not motivated to read
  every word. It shows on mobile too, and mirrors in right-to-left languages.
- **Other measured patterns**: layer-cake (headings only), spotted (hunting one word or number),
  marking, bypassing, commitment. On well-formatted pages, spotted runs slightly more than F.
- **Z-pattern and Gutenberg diagram: (folk).** Not among NN/g's measured patterns; they come from blogs
  reasoning from reading order. Don't lay a design out "along the Z".
- **Strong cues override default scanning**: size, contrast and isolation decide where the eye goes,
  so put the focal thing where those are strongest.
- **The first two words carry the meaning**: readers see a line's third word far less often than the
  first two. Put the word that carries the meaning first.

**How many levels** (NN/g, Gordon 2021; practitioner, expert UI guidance, not a perception threshold):
- No more than **3 sizes**; **at most 2 large elements**; the most important element is the largest.
- **At most 3 contrast variations** in a complex design, or 2 primary + 2 secondary colours in a simple one.
- Hierarchy comes from value and saturation contrast against what is around an element, not from a
  colour itself. Never let colour alone carry the ranking.

**Ratios between levels**: modular scales (1.25, 1.333, 1.5, 1.618) are convention; NN/g's web range
is about ×1.4 a step, for pages read up close. A thumbnail is read at 10–30% size in under a second,
so make the steps bigger: headline **≥2×** the secondary text (inference). `type-and-colour.md` has
the scales.

- **Thumbnails and social tiles**: 1 focal point, at most 1 supporting element, an optional brand
  mark (inference, fits NN/g's 2 large elements).
- **Brand guide pages** are text-heavy, so F and layer-cake apply: front-load headings, bold the key
  terms, keep a left-aligned spine of headings.

**Blur test** (NN/g): blur at 5, 10 and 20 px on a ~1280-wide design (≈0.4%, 0.8%, 1.6% of the
width). At the middle radius the intended focal element should still be the darkest, brightest or
most saturated blob. In NN/g's example a strongly coloured element no one meant to stress took over
at 20 px: the content's own colour can break a template's hierarchy.

## 4. Folk vs evidence

Tools for a first placement, never laws, and never a reason to override legibility or a safe zone.

| Rule | What the evidence says | Use it as |
|---|---|---|
| Golden ratio, 1.618 (folk) | Boselie 1992: no preference between 1.5 and 1.618. Davis & Jahnke 1991: a strong preference for 1:1 squares instead. Godkewitsch 1974: an earlier "preference" came from the range of shapes shown. A 2021 eye-tracking study: only a slight preference (53%). A 2025 study (4,835 people): it varies by person and culture. | if a ratio is needed, 3:2 to 5:3 or 1:1 are as defensible; spiral overlays justify nothing |
| Rule of thirds (weak) | Amirshahi et al. 2014: a minor role at most; highly rated photos and paintings scored as low as photos that ignore it, and only the least appealing images all scored low (a weak floor). It comes from 1797 advice for landscape painting. | start points for a focal point (the script draws them on the sheet) |
| Z-pattern, Gutenberg diagram (folk) | no eye-tracking support (§3) | nothing: place by size and contrast |
| Visual centre above the true centre (folk) | standard teaching, no source found | an optional small nudge |

## 5. Small sizes and feeds

### How big a thumbnail really is

Design for the smallest view and the largest. The sizes below are third-party (practitioner), they
conflict, and none is official.

| Surface | Reported size | Share of a 1280 master |
|---|---|---|
| Mobile notification | ≈120×67 | 9.4% |
| Desktop suggested sidebar (most cited) | ≈168×94 | 13.1% |
| Mobile home or search (one source) | ≈246×138 | 19.2% |
| Mobile home (another source) | ≈320×180 | 25% |
| Desktop home or search | ≈360×202 | 28.1% |
| TV | the full screen | 100% or more |

- The mobile home feed is full-width on most phones, which is why sources disagree.
- **The TV is now YouTube's top US device by watch time** (YouTube's CEO, 2025; Nielsen gave YouTube a
  record 15.8% of US TV-screen time in October 2026). A thumbnail is also judged big, from across a
  room, where faint texture, cheap upscales and tiny text show. Bold at 13%, clean at 100%.
- **Preview set** (inference): 9%, 13%, 19% and 28% of a 1280 master (a third of those on 3840),
  plus full size. The usual "test at 10–20%" covers the real worst cases.

### The glance test

- Appeal *can* be judged from a 50 ms glimpse, agreeing with longer looks (Lindgaard 2006, research):
  people can judge that fast, not that they always do. Complexity and prototypicality sway judgement
  **even at 17 ms** (Tuch 2012, research).
- **Test**: show it at feed size for under a second, then ask what it was about. If the answer needs
  a second look, simplify.

### Words on a thumbnail

- **Minimum headline height** (inference from research): the critical print size is about 0.2° of
  visual angle for the x-height (Legge & Bigelow). In a desktop sidebar seen at ~60 cm that is an
  x-height of ~8–9 px in a 94 px tile, ~9% of frame height. Bold caps are ~1.4× the x-height, so the
  **headline cap height is ≥ ~12–13% of frame height**: ≥ ~90 px on 720, ≈270 px on 2160.
- **Aim for 15–20% for the main word(s)**: glance reading, older viewers and busy grounds need margin.
- **Word count** (practitioner): vidIQ's median is 5 where there is text, Paddy Galloway 4–5 (via a
  talk summary), 1of10 3–4. Use 0–3 when the picture carries the hook, up to 5 normally, never more
  than ~7. One dominant hook plus at most one supporting line.
- **Type**: weights 700–900, open letterforms, a dark stroke or shadow. In a driving-simulator glance task, a
  humanist sans cut men's glance time by 10.6% against a squared grotesque (Reimer 2014, research). Keep text
  off the face and clear of the bottom-right corner.

### What breakout thumbnails share: correlation only

- **vidIQ, June 2026** (practitioner, descriptive; 500 breakout long-form videos): a face on **69%**
  (75% of the top 100, **80%** of the top 50); overlay text on **72%**, **median 5 words**; high
  contrast 56/50/46%; a face or high contrast 88–92%; exaggerated "shock" faces only **5%** (6% of the
  top 50). Another study of 1,043 channels with 100k+ subscribers: faces 71%, shocked faces ~1 in 10.
- vidIQ says it describes hits, not what causes them. An IEEE study of 1,600 videos found complexity,
  text, sentiment and faces had **negligible effects** on views (research). Read these numbers as the
  genre's norm (prototypicality, §6), not as a click-through lever.
- **YouTube's own advice** (official, 2011 blog): work small and large; faces work better; show the
  result, not the process; match the content.
- **Subject size** (inference): the focal subject fills ~25–40% or more of frame height; a face ~30–40%
  or more, so the eyes and mouth still read at 13%. The expression is legible and true to the video,
  not over-acted.

### The duration badge and other overlays

- **Bottom-right: the duration badge.** Keep text, faces and logos out of about the bottom-right
  **18% of the width × 15–16% of the height**, ≈230×115 px on 1280×720 (inference; sources say only
  "bottom-right corner"). The script covers 18% × 16%.
- **Bottom edge: the watched-progress bar.** Keep critical detail off the bottom strip.
- No source gives the geometry of the overlays (badge, watch-later, queue) per surface.

### 9:16: Shorts, Reels, TikTok

**No official organic spec**; third-party figures differ by ~100 px at the top and bottom (practitioner):

| Source | Safe area on 1080×1920 | Blocked |
|---|---|---|
| TikTok guide A | 900×1492 | ≈108 px top, 320 bottom |
| TikTok / Reels guide B (the usual Reels figure) | 996×1400 | 210 top, 310 bottom |
| Reels, boosted content | 1010×1280 | 220 top, 420 bottom |
| "Universal" default | 900×1400, centred | 260 top, 260 bottom, 90 a side |
| Meta, Stories and Reels (its ad guides, read by third parties; one zone for both since March 2026) | Stories ≈950×1266; Reels ≈950×978 | 14% top (≈270); bottom 20% on Stories (≈384), up to 35% on Reels (≈672; 40% with disclaimers); 6% a side (≈65) |
| Buffer, organic Stories (2026) | 1080×1300 | 310 top, 310 bottom |

- **Instagram publishes no organic pixel zone** for Stories or Reels (official: its help centre only
  says to keep the top, bottom and sides clear). Meta's ad figures are the best numbers there are,
  and the script uses them (third-party): `story` covers the top 14%, the bottom 20% and 6% a side;
  `reel` the top 14%, the bottom 35% and 6% a side. Billo treats the whole 35% as unsafe because
  captions vary in length.
- **Shorts and TikTok**: use `reel`, the strictest. The older organic box above (x 90–930,
  y 260–1570, inference) leaves ~150 px on the right for the button rail: check the rail by eye.
- **The Reel cover**: upload 1080×1920; the profile grid shows its centre **1080×1440**, so the
  title, face and logo go inside it (third-party). Buffer keeps the top and bottom 480 px of a Reel
  thumbnail clear, and some guides use the centre 1080×1080: stricter, for a cover that must also
  survive other crops. `reel`'s grid view shows the 3:4 crop.
- **Before locking a template**, check it with TikTok's "Save to drafts" or the Reels preview with the
  interface on; Remotion ships safe-zone overlay images.

### Instagram, Pinterest and Dribbble feeds (checked 2026-12)

**Instagram changed shape twice.** The profile grid became 3:4 tiles in January 2025 (third-party),
and native 3:4 uploads (1080×1440) came on 28 May 2025 (official: Mosseri, as reported).

- **Every post is centre-cropped to 3:4 on the profile grid**; the full post shows when opened, and
  Edit › Adjust preview moves the crop after posting (third-party). A carousel shows its first slide.
  What the crop keeps (inference):

  | Upload | Kept on the grid | Lost |
  |---|---|---|
  | 1080×1440 (3:4) | all | nothing |
  | 1080×1350 (4:5) | 1012×1350 | ~34 px left and right |
  | 1080×1080 (1:1) | 810×1080 | 135 px left and right |
  | 1080×566 (1.91:1) | 425×566 | ~328 px left and right |
  | 1080×1920 (9:16 Reel) | 1080×1440 | 240 px top and bottom |

- **The API takes 4:5 to 1.91:1 only** (JPEG, 8 MB; official, Meta). So 3:4 is safe when the post goes
  up from the app, and a scheduler needs 4:5. A 1080×1440 master serves both: the 4:5 version trims
  45 px top and bottom (inference). `social`'s "API 4:5" view shows that trim on a 3:4 picture.
- **Carousels**: up to 20 photos and videos in the app since August 2024 (reported); Meta's own API
  docs say 10 in one place and 20 in another (official, conflicting). The first slide sets every
  slide's ratio unless the Mixed option is chosen (third-party): make every slide the same size.
  Slides can be reordered after posting, not added (reported, March 2026).
- **The "1/N" counter** sits in the top-right corner of a carousel (observed in the app). No source
  measures it: the script's box, the right 15% × the top 9%, is an estimate.
- **The tile is tiny**: about 130 pt wide on a 393 pt phone (inference). Only shapes, colour blocks,
  faces and 2–4 very large words survive there.
- **Pinterest**: 2:3, 1000×1500 is the standard pin; taller pins "might get cut off" in feeds; carousel
  pins take 2–5 images, 1:1 or 2:3; put the key message at the top (official). Where a long pin is cut
  is not published: `pin`'s feed view takes the centre 2:3. Pinterest told Buffer it limits images
  longer than 1500 px (reported).
- **Dribbble**: shots at least **1600 px wide** (official); the feed thumbnail is **4:3** and wider
  shots are cropped to it (third-party). The thumbnail can be cropped by hand from any block
  (official). 1600×1200 is the common upload (third-party); 2400×1800 is not confirmed by any source.
- **TikTok's profile grid** shows a cropped cover. The crop isn't in this research: keep the cover's
  title in the middle band and check it in the app.

### Words in a feed post

No platform publishes a minimum text size. Apple's iOS sizes (**17 pt default, 11 pt minimum**;
official, Apple HIG) turned into canvas pixels give floors (inference):

| Seen as | Canvas px per pt | 11 pt floor | 17 pt comfortable | Use for |
|---|---|---|---|---|
| Instagram, Threads, Facebook, LinkedIn feed (1080 wide, full width on a 393 pt phone) | ~2.75 | ~30 px | ~47 px | body ≥ 44–48 px; captions on slides ≥ 32 px |
| Story or Reel frame (1080 wide) | ~2.75 | ~30 px | ~47 px | body ≥ 48 px; headlines 90–140 px |
| X single image (~320 pt wide in the timeline) | ~3.4 | ~37 px | ~57 px | body ≥ 56 px |
| Pinterest two-column feed (1000 wide, ~185 pt) | ~5.4 | ~59 px | ~92 px | headline ≥ 90 px |
| Instagram profile-grid tile (~130 pt) | ~8 | ~88 px | ~135 px | a cover hook ≥ 130 px if it must read on the grid |

These are floors: thin or decorative faces need more. The script's views use those widths (393,
185 and 130 px): a word OCR loses there may be under the floor, so look at that tile (OCR is
stricter than people).

## 6. Clutter and complexity

**Clutter is measurable** (research, Rosenholtz et al. 2005, 2007):
- **Feature Congestion**: how much colour, orientation and luminance vary place to place. Clutter is
  the state where adding one more eye-catching item gets hard.
- **Subband Entropy**: the entropy of a wavelet decomposition in CIELab. **Edge density**: the share of
  edge pixels.
- **JPEG file size** correlated highly with Feature Congestion: a cheap proxy. MIT has the reference
  code; `visual-clutter` is a Python port.

**What drives first impressions** (research):
- **Low complexity + high prototypicality was most appealing** (Tuch 2012). Complexity is processed
  first; prototypicality starts weaker and catches up with longer looks.
- **Complexity matters more than colourfulness** (Reinecke 2013: 450 websites rated after 500 ms; the
  two together explained about half the appeal ratings, colourfulness far less). Age, gender and
  education shift taste; a ~40,000-person follow-up confirms preferences differ by group.
- **Caveat**: these are website studies. For thumbnails, the IEEE study found complexity's effect on
  views negligible.

**How to use it**
- **Simple inside**, so the focal element pops, and **different from the feed** around it: one unusual
  colour or shape stops the scroll. Still **recognisably its genre**: novelty in one element, not many.
- **No published pass/fail line**: compare against strong references of the same kind and the brand's
  approved work.
- **Quick relative check** (inference): save candidates as JPEG at a fixed quality at feed scale
  (13–20%). One much larger than strong references is probably cluttered. The script's edge-density
  warning (above 22%) is a starting point, not a standard.

## 7. Balance and visual weight

**What adds weight** (practitioner; no study ranks these against each other):

| Source | Note |
|---|---|
| Size, area | area counts, not the number of items (NN/g) |
| Value contrast with its surroundings | on a light ground dark things weigh most; on a dark ground, light ones |
| Saturation | saturated warm colours (red, orange) pull hardest: keep them for the focal point or a warning |
| Isolation | more empty space around an element gives it more emphasis (NN/g) |
| Texture, detail | busy areas weigh more than flat ones (standard teaching) |
| Position | weight far from the centre tips the balance more (standard teaching, after Arnheim) |
| Faces and text | pull attention beyond their pixel contrast (inference); the script's heat map underrates both, so judge them by eye |
| Shape | pointed shapes look smaller and lighter than circles or squares of the same box |

**Measuring it** (research):
- Arnheim's "centre of perceptual mass": each element's weight acts about the frame's centre.
  Hübner & Fillinger (2016) found its deviation from the centre (DCM) explained *balance ratings*
  better than Wilson & Chatterjee's APB score, while APB predicted *preference* better. The script
  reports the centre of weight on a saliency map.
- **Balance → liking is mixed**: Locher (1996) found the computed centre and balance judgements less
  linked than theory said; Silvia & Barona (2009) found no real link between APB and liking.
- **So balance is a check for lopsidedness you didn't intend**, not a beauty target. Deliberate
  tension (an off-centre subject) is fine while the hierarchy still reads.

**Checks**: (1) centre of weight vs the frame centre, or vs the intended off-centre anchor; (2) mirror
test: flip it horizontally, and if it suddenly tips, the balance leans on reading order; (3) blur at
the middle radius: the heaviest blob is the intended focal point; (4) view at 13%; (5) for a
deliberate asymmetry (subject left, words right), the two sides' weights within ~1.5× (inference).

## 8. Platform table

Checked 2026-12. The Instagram, Pinterest and Dribbble rows changed in 2025 and 2026 (§5 has the
detail); re-check them at kit time.

| Format | Canvas | Safe area / covered zones | Seen at | Notes |
|---|---|---|---|---|
| YouTube thumbnail | 3840×2160 recommended; 1280×720 within spec; min width 640; ≤50 MB; JPG/PNG (official) | bottom-right duration badge ≈18% × 15–16%; progress bar along the bottom (inference) | ≈120–360 px wide in lists (third-party); full screen on TV | older versions of the help page said 1280×720, 2 MB |
| Shorts thumbnail | 2160×3840, 9:16, min height 640 (official) | as for 9:16 below | phone feeds | |
| YouTube banner | 2560×1440 recommended, min 2048×1152, ≤6 MB (official) | 1235×338 at the minimum (official) = ≈1546×423 at 2560 (inference): centred, 60.4% of the width × 29.4% of the height | desktop 2560×423 strip, tablet 1855×423, phone 1546×423, TV the whole canvas (third-party) | outside the safe area is bleed only: TV shows it, phones crop it |
| Profile picture | square, ≤15 MB, **renders at 98×98** (official); 800×800 upload is common practice, not on the current page | shown as a circle: the symbol inside the inscribed circle with 10–15% padding (inference) | 98 px; ~40 px by comments (inference) | the symbol alone (the ladder in `logos-and-identity.md`) |
| Video watermark | ≥150×150 square, <1 MB; last 15 s, from a set time, or throughout (official) | hidden during the end screen (official) | small, over any footage | symbol only, one colour, a subtle edge |
| End screen | the video's own frame | last **5–20 s**, video ≥25 s, **≤4 elements**, custom image ≥300×300 (official); no pixel safe area: ≥5% from edges, element zones left empty (inference) | player size | absent on mobile web, made-for-kids, YouTube Music, 360°; the end card carries the logo |
| Shorts / TikTok | 1080×1920 | no official organic spec: box x 90–930, y 260–1570 (inference from third-party); Meta's Reels figures are stricter (below) | full phone screen; small previews | `--kind=reel`; check the right-hand rail and the in-app preview |
| Instagram feed post, carousel | **1080×1440 (3:4)**, native since 28 May 2025 (official, as reported); 1080×1350 (4:5), 1080×1080, 1080×566 (third-party). API: 4:5 to 1.91:1, JPEG, ≤8 MB (official) | profile grid: a centre **3:4** crop of every post since Jan 2025 (third-party): a 4:5 keeps 1012×1350, a 1:1 810×1080 (inference). Carousel: the "1/N" counter top-right (observed; the script's box, right 15% × top 9%, is an estimate) | feed ≈393 px wide; grid tile ≈130 px (inference, a 393 pt phone) | carousels hold up to 20 in the app (reported); one size for every slide; 3:4 from the app, 4:5 through a scheduler or the API |
| Instagram story | 1080×1920 | no organic spec (official); Meta's figures: top **14%** (≈270 px), bottom **20%** (≈384), **6%** a side (≈65) (third-party) | full phone screen | Buffer keeps the top and bottom 310 px free of text (third-party) |
| Instagram Reel | 1080×1920; cover 1080×1920 | top **14%**, bottom up to **35%** (≈672; caption and buttons), 6% a side (third-party, Meta's figures); the cover shows its centre **1080×1440** on the grid (third-party) | full phone screen; grid tile ≈130 px | Buffer keeps the top and bottom 480 px of a cover clear (stricter) |
| Pinterest pin | **1000×1500, 2:3**; PNG or JPEG, 20 MB desktop, 32 MB in the app (official) | taller pins "might get cut off" in feeds (official; where is unpublished) | two-column feed ≈185 px wide (inference); close-up full width | carousel pins: 2–5 images, 1:1 or 2:3 (official); key message at the top (official); longer than 1500 px is limited (reported) |
| Dribbble shot | at least **1600 px wide**; images ≤10 MB (official); any ratio, in blocks | the feed thumbnail is **4:3**: wider shots are cropped to it (third-party); the crop can be set by hand (official) | no published size | 1600×1200 (or 3200×2400) cover; 2400×1800 is unconfirmed |
| Open Graph | ≥1200×630 (1.91:1); min 200×200; large previews ≥600×315; ≤8 MB (official, Meta) | some surfaces crop toward a square: logo and title central (inference) | varies by app | cached by URL: a changed image needs a new URL |
| Favicon | square, ≥8×8, larger than 48×48 recommended (official, Google) | none | 16, 32, 48 px | 180×180 Apple touch and 512×512 PWA icons are common practice (unverified); redraw the mark for 16 px |

The script's `--kind` covers these: `thumbnail` (badge zone; 360, 246 and 168 px views), `banner`
(the centred safe area), `social` (393 px feed, the 4:5 API trim of a taller post, the 130 px 3:4
grid crop, the carousel counter), `story` (top 14%, bottom 20%, 6% a side), `reel` (top 14%, bottom
35%, 6% a side, the cover's 3:4 grid crop), `pin` (185 px two-column feed cut to 2:3, 393 px
close-up), `dribbble` (the 4:3 thumbnail at 393 px and an eighth of the width; under 1600 px wide is
flagged), `logo` (16, 32, 48 and 98 px), and `frame`, `poster` and `guide`. Words under a covered
zone and words outside a cropped view are flagged by name. Check the 120 px notification view and a
full-size TV view by eye.

## Sources

- NN/g: [F-shaped pattern](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/) · [Visual hierarchy, blur test](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) · [Gestalt proximity](https://www.nngroup.com/articles/gestalt-proximity/)
- [Material spacing](https://material.io/design/layout/spacing-methods.html) · [Müller-Brockmann excerpt](https://openlab.citytech.cuny.edu/langecomd3504fa2019/files/2018/10/MullerBrockmann_Grid_Des-Phil.pdf)
- Rule of thirds: [Amirshahi et al. 2014](https://uniklinikum-jena.de/anatomie1_media/Inhalte/AmirshahiARTP2014-font-1.pdf) · Golden ratio: [review](https://pmc.ncbi.nlm.nih.gov/articles/PMC3485848) · [2021 eye-tracking](https://pmc.ncbi.nlm.nih.gov/articles/PMC9787369/)
- [vidIQ thumbnail study](https://vidiq.com/research/youtube-thumbnail-study/) · [IEEE thumbnail study](https://ieeexplore.ieee.org/abstract/document/10405243/) · [1of10 on thumbnail text](https://1of10.com/blog/youtube-thumbnail-fonts-text/)
- [Legge & Bigelow 2011, print size](https://pmc.ncbi.nlm.nih.gov/articles/PMC3428264) · [Reimer et al. 2014, glance legibility](https://dspace.mit.edu/handle/1721.1/96509)
- Clutter: [Rosenholtz et al. 2007](https://pubmed.ncbi.nlm.nih.gov/18217832) · [MIT code](https://dspace.mit.edu/handle/1721.1/37593)
- First impressions: [Lindgaard 2006](https://tandfonline.com/doi/abs/10.1080/01449290500330448) · [Tuch et al. 2012](https://research.google/pubs/the-role-of-visual-complexity-and-prototypicality-regarding-first-impression-of-websites-working-towards-understanding-aesthetic-judgments/) · [Reinecke et al. 2013](https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf)
- Balance: [Hübner & Fillinger 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4786554)
- YouTube Help: [thumbnails](https://support.google.com/youtube/answer/72431) · [channel branding](https://support.google.com/youtube/answer/10456525) · [end screens](https://support.google.com/youtube/answer/6388789)
- TV watch time: [Tubefilter, Oct 2026](https://www.tubefilter.com/2026/10/22/nielsen-the-gauge-youtube-record-watch-time-share-us-tv/amp/)
- 9:16 safe zones: [adaptlypost 2026](https://adaptlypost.com/en/blog/social-media-safe-zones-2026-complete-guide) · [Ignite Social Media](https://www.ignitesocialmedia.com/content-creation/what-are-the-safe-zones-for-tiktoks-and-instagram-reels/) · [Meta ads zones (lilachbullock)](https://www.lilachbullock.com/instagram-reels-safe-zone/) · [Billo, Nov 2026](https://billo.app/blog/meta-ads-safe-zones) · [AdsUploader](https://adsuploader.com/blog/meta-ads-safe-zones)
- Reel covers: [Lilach Bullock](https://www.lilachbullock.com/instagram-reels-cover-size/) · [Hopper HQ](https://www.hopperhq.com/blog/instagram-reel-size/)
- Instagram 2024–26: [3:4 grid, PetaPixel Jan 2025](https://petapixel.com/2025/01/23/instagram-swaps-square-profile-grids-for-rectangles/) · [3:4 uploads, 9to5Mac May 2025](https://9to5mac.com/2025/05/29/instagram-changes-standard-photo-aspect-ratio/) · [grid crops, Kapwing](https://www.kapwing.com/resources/instagrams-new-grid-layout-size-and-dimensions-2025/) · [Adjust preview, Buffer](https://buffer.com/resources/instagram-grid/) · [Meta, IG User Media (API ratios)](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media) · [20-item carousels, MacRumors](https://www.macrumors.com/2024/08/08/instagram-20-photos-carousel-posts/) · [mixed ratios, Kapwing Dec 2025](https://www.kapwing.com/resources/how-to-post-multiple-images-with-different-sizes-to-instagram/) · [reordering, Social Media Today Mar 2026](https://www.socialmediatoday.com/news/instagram-allows-users-to-rearrange-carousel-posts/815490/) · [Buffer, image sizes 2026](https://buffer.com/library/social-media-image-sizes)
- [Pinterest product specs](https://help.pinterest.com/business/article/pinterest-product-specs) · [Pinterest creative best practices](https://business.pinterest.com/en-gb/creative-best-practices)
- Dribbble: [Help, creating shots](https://help.dribbble.com/en/articles/11062601-creating-dribbble-shots) · [FeedSpring](https://docs.feedspring.com/introduction/feeds/dribbble) · [UniLink, May 2026](https://unil.ink/blog/dribbble-shot-size-2026)
- [Apple HIG, typography](https://developer.apple.com/design/human-interface-guidelines/typography)
- [Meta, Open Graph images](https://developers.facebook.com/docs/sharing/webmasters/images/) · [Google, favicons](https://developers.google.com/search/docs/appearance/favicon-in-search) · [Buffer, Instagram sizes](https://buffer.com/library/instagram-image-size)
