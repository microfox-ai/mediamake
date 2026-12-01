# Principles of design: a working reference

How to use each principle while making a design and while critiquing one. Read the section you need;
the reviewer table in [Critique and process](#critique-and-process) is the one-screen version.

Trust tags: **(standard)** a published standard or platform rule · **(research)** lab, field or
eye-tracking studies · **(practitioner)** design-system, textbook or studio guidance, and rules derived
from it · **(folk)** widely repeated, weak or no evidence.

**Contents:** [Where the lists come from](#where-the-lists-come-from) · [Elements](#the-elements) ·
[1 Hierarchy](#1-hierarchy) · [2 Emphasis](#2-emphasis) · [3 Contrast](#3-contrast) · [4 White space](#4-white-space-and-figureground) ·
[5 Proximity, alignment](#5-proximity-and-alignment) · [6 Balance](#6-balance) · [7 Proportion](#7-proportion-and-scale) ·
[8 Repetition](#8-repetition-rhythm-and-pattern) · [9 Movement](#9-movement) · [10 Unity](#10-unity-variety-and-harmony) ·
[Legibility](#legibility-and-accessibility) · [Gestalt](#gestalt-why-the-principles-work) ·
[Folk vs evidence](#folk-vs-evidence) · [Critique and process](#critique-and-process) · [Sources](#sources)

## Where the lists come from

There is no canonical list: Williams counts 4 (contrast, repetition, alignment, proximity), NN/g 5,
Adobe Express 8, Superside 13, Lidwell's *Universal Principles of Design* 125. The shared core:
**hierarchy/emphasis, contrast, balance, repetition, proximity, alignment, white space**.

Superside's 13 are the starting point: emphasis, balance, contrast, repetition, proportion, movement,
white space, rhythm, pattern, hierarchy, variety, unity, harmony. Principles are relationships between
placed elements: elements are *what*, principles are *how*. The 13 overlap, so this file merges rhythm
and pattern into repetition (8), variety and harmony into unity (10), proportion with scale (7).
Hierarchy and emphasis stay apart: hierarchy decides what is understood and in what order, emphasis
what is noticed first.

What the 13 leave out and practice needs: **alignment and grid**, **proximity and common region**,
**scale**, **framing and cropping**, **figure/ground**, **legibility and accessibility**,
**signal-to-noise** (Lidwell: cut what doesn't carry the message). Their "movement" is the eye's path
through a still; animation is `motion.md`. Gestalt is descriptive perception research; principles are
prescriptive advice built on it. For a testable claim prefer NN/g, Lidwell and Gestalt research.

## The elements

The materials (Superside's 7, after UC Berkeley). When something is wrong, first decide whether a
material is wrong (an element: a font, a colour) or the arrangement (a principle), and say which.

| Element | Use it |
|---|---|
| Line | Real and implied. Edges that line up make lines the eye follows; alignment is built from them |
| Shape | Carries tone: round reads soft, sharp angles urgent (practitioner). A pointed shape looks smaller than a circle or square in the same box: enlarge it (practitioner) |
| Form | Volume, real or shaded. Keep one light direction across a set |
| Colour | The fastest carrier of recognition and the most constrained by accessibility (Superside). Hue alone ranks little; value and saturation rank (NN/g) |
| Value | Lightness alone. Check every design in greyscale; weak value contrast is the commonest cause of illegible type over images (Superside) |
| Space | Positive and negative. Crowding comes from inconsistent spacing more than from too much content (Superside) |
| Texture | Breaks first at small sizes: test at the smallest format it runs in (Superside) |

## 1. Hierarchy

The ranking of what is read first, second, third, by size, weight, colour, position and space: designed
or accidental. Start here; polishing before ranking looks good and says nothing (Superside).

- **Apply**
  - Write the ranking down before drawing: level 1 (one item), level 2, level 3.
  - ≤3 sizes, ≤2 large elements, ≤3 contrast variations; 2 primary + 2 secondary colours in a simple
    design (NN/g, practitioner). Rank with value and saturation, not hue (NN/g).
  - Small views need bigger steps: a thumbnail headline ≥2× its secondary text (practitioner, derived).
  - Front-load words: the first 2 words of a line carry the gist (NN/g eye tracking, research).
- **Fails:** everything at one size and colour; an accidental ranking (a saturated secondary item or a
  busy patch outranks the headline); mostly all-caps text; many colours of similar value.
- **Spot it:** first-read test (name 1st, 2nd, 3rd: tied or out of order fails). Blur at about 0.4, 0.8
  and 1.6% of the width (NN/g's 5/10/20 px on ~1280 px): level 1 stays the strongest blob at the middle.
- **Brand:** a lock-up ranks too: mark or name first, tagline last.

## 2. Emphasis

One deliberate focal point, by scale, colour, isolation, position, contrast or motion: the principle with
the most direct commercial effect (Superside). Basis: the von Restorff effect, the odd one out is noticed (research).

- **Apply**
  - One level-1 thing. Make it differ from every neighbour on one strong dimension (value or size
    first), and isolate it with space. Keep the most saturated colour for it (NN/g).
  - Thumbnails and social tiles: 1 focal point + ≤1 supporting element + an optional mark (practitioner).
- **Fails:** emphasising four things emphasises nothing (Superside); rivals (a face, a headline and a
  logo all pulling); an accidental focal point from a bright or busy patch.
- **Spot it:** the saliency heat map peaks on the intended thing; count the rivals; ask "what do you see
  first?"; the largest blur exposes accidental focal points (NN/g).
- **Brand:** a mark carries one idea; two competing ideas in one mark both die at small size.

## 3. Contrast

Difference in value, colour, scale, weight, shape or texture that separates parts and says they differ
in role. Low contrast is the commonest reason creative underperforms (Superside, practitioner).

- **Apply**
  - Make differences big: if two things aren't the same, make them clearly different (Williams). Value
    first, then hue, size, weight; also typographic (case, width), textural, warm vs cool.
  - Text ≥4.5:1, large text ≥3:1, graphics needed to understand the content ≥3:1 (WCAG 2.2 SC 1.4.3
    and 1.4.11, standard). APCA and the details: `type-and-colour.md`.
  - Don't fade text to demote it; it costs legibility (NN/g). Demote with size or position.
- **Fails:** timid differences (two sizes or weights within about 20%); hue contrast without value
  contrast (gone in greyscale and for colour-blind viewers); text on a photo that dips under some letters.
- **Spot it:** greyscale; contrast per word against its real ground, not the average; colour-blind
  simulation; size and weight pairs within ~20%. A palette needs a light and a dark that carry text on
  each other (the `--pairs` table).

## 4. White space and figure/ground

White space is chosen, not leftover: it isolates (emphasis), groups (proximity) and signals confidence,
so premium brands use more (Superside). Figure/ground: which region reads as the thing, which as ground.

- **Apply**
  - Give the most important element the most space (NN/g). One spacing scale (4- or 8-unit steps;
    `layout-and-small-sizes.md`) keeps it consistent. Social graphics parse at scroll speed: clean ground.
  - Regions read as figure when convex, smaller, enclosed, symmetric or lower in the frame; the cues add
    up in real images (Wagemans 2012, research).
- **Fails:** crowding from inconsistent gaps; space pooled in corners instead of around the focal point;
  equal-area, equal-value shapes whose figure and ground flip by accident.
- **Spot it:** squint (does the subject separate?); the script's quiet share and edge density; invert a
  mark and check which region reads as figure at the smallest size.
- **Brand:** a negative-space mark works only if the hidden figure survives the smallest size; treat it
  as a bonus, not the idea. Clear space is white space with a rule. Any "% of canvas empty" figure is folk.

## 5. Proximity and alignment

Proximity: things close together read as one group. Alignment: shared edges, centre lines or columns,
so the eye sees one structure. Both are in Williams, Adobe and Lidwell, not in Superside's 13.

- **Apply**
  - Gaps inside a group clearly smaller than between groups: start at 1.5× or more (Kubovy's distance
    law: past a ratio of about 1.5, grouping along the longer gap almost never happens; research).
  - Proximity beats similar colour or shape (NN/g; Lidwell). Box things (common region) only where
    spacing can't group them (NN/g).
  - One alignment per block (never centred mixed with left), every edge on a shared line; round and
    pointed shapes overshoot slightly to look aligned. If it looks off, check alignment first (Adobe).
- **Fails:** equal spacing everywhere; a caption halfway between two images; an unrelated item near a
  group read as part of it (NN/g); near-misses a few pixels off; box-in-box clutter.
- **Spot it:** measure inner vs outer gaps; draw guides through edges and list orphan edges; remove a
  box and see if the group holds. Eyes can't judge 1–6 px: measure, or read positions from the source.
- **Brand:** the mark-to-name gap is smaller than the lock-up's clear space, so they read as one (practitioner).

## 6. Balance

Visual weight around the centre. Symmetrical reads stable, formal, trustworthy (finance, institutions);
asymmetrical energetic and contemporary, judged not measured; radial spreads from a centre (Superside; NN/g).

- **Apply**
  - Weight comes from area, contrast with the surroundings, saturation, isolation and position, not item
    count (NN/g); faces and text pull beyond their pixels; on a dark ground light and saturated weigh most.
  - Asymmetry: offset a large quiet mass with a small dark or saturated one (Adobe); keep the two sides
    within about 1.5× of each other's weight (practitioner, derived).
  - Centre-of-mass measures predict balance *judgements* (Hübner & Fillinger 2016), but "balanced =
    liked" is weak (Locher 1996; Silvia & Barona 2009): check for unintended lopsidedness only.
- **Fails:** one corner heavy by accident; dead-centre stillness where energy was wanted; a heavy logo
  pulling against the subject.
- **Spot it:** the script's centre of visual weight vs the frame centre (or the intended anchor); mirror
  the image (if the mirror tips, the weight leans on reading order); blur to see the masses.

## 7. Proportion and scale

Scale: size against the frame and neighbours, the tool of hierarchy. Proportion: size relationships in a
thing and across a system: mark to name, headline to body, each colour's share.

- **Apply**
  - 3 size steps (NN/g). One type-scale ratio used everywhere; 1.2–1.5 is common, and the named ratios
    are convention, not evidence (practitioner). Set palette shares on purpose; 60-30-10 is a check on
    dominance, not a law (folk).
  - On a thumbnail the focal subject fills roughly 25–40% of the frame height (practitioner, derived).
- **Fails:** unresolved proportion, which looks like a mistake (an icon slightly too big beside a
  wordmark, two items almost the same size); many sizes, none dominant; a ratio worshipped as proof.
- **Spot it:** count the distinct sizes; check that one step repeats, not whether it equals 1.618;
  compare the palette's measured shares with the brand's. The guide fixes the mark-to-name ratio.

## 8. Repetition, rhythm and pattern

Repetition: reuse a device (radius, grid, photo treatment, colour role) until it needs no explanation.
Rhythm: the interval between recurrences. Pattern: repetition become a surface.

- **Apply**
  - Same role, same style; break the pattern only for what must stand out (IxDF). Every repeated device
    earns its place (Superside).
  - Rhythm sets pace: tight intervals feel fast and urgent, wide even ones calm, growing or shrinking
    ones accelerate (Superside, practitioner).
  - Pattern fills space, makes packaging recognisable, builds icon systems; organic reads softer than geometric.
- **Fails:** near-duplicates (two blues, two radii, two stroke widths) read as errors, not a system; a
  pattern fighting the type on it; fine pattern turning to grey mush at small size.
- **Spot it:** inventory the tokens (colours, radii, strokes, type styles) and flag near-duplicates; lay
  a set side by side; check pattern at the smallest view.
- **Brand:** the same sting, end card, watermark and thumbnail treatment every time builds recognition.

## 9. Movement

The path the eye takes through a still, built from hierarchy, contrast, repetition, lines, gaze and
gradients (Superside). Not animation (`motion.md`).

- **Apply**
  - Strong cues (size, contrast, isolation) override default scan paths (NN/g eye tracking, research):
    start the path at the strongest cue. Plan it: focal point → message → brand or action.
  - Steer with leading lines, a face's gaze, a pointing shape, or a gradient pulling toward its light end.
  - Text-heavy pages are scanned in F and layer-cake patterns (NN/g, research): front-load headings.
    Don't lay out "along the Z": the Z-pattern and Gutenberg diagram lack eye-tracking support (folk).
- **Fails:** a gaze or arrow pointing out of the frame; a dead end after the focal point; two competing paths.
- **Spot it:** the heat map's peaks in the intended order; every line and gaze points at the next item.

## 10. Unity, variety and harmony

Unity: every part belongs to one system. Variety: enough change to stay alive. Harmony: whether the
result is worth looking at (the most subjective).

- **Apply**
  - Variety inside a fixed frame: change one or two dimensions (colour, pose, layout), hold the rest
    (Superside's Duolingo example). Too much unity looks flat; too much variety is noise.
  - Unity scales worst: 5 assets are easy, 5,000 hard. Write the rules (tokens, grid, colour roles) down.
  - Fix the core codes (mark geometry, 1–2 signature colours in a set ratio, one display face, one motif,
    one sting) and vary the expressions by a rule (practitioner).
- **Fails:** each piece of a set invents its own style; a set so uniform nothing tells the pieces apart;
  a palette drifting from the brand's; one part borrowed from another system.
- **Spot it:** a set side by side; count the dimensions that vary between siblings (1–2 alive, 0 flat,
  4+ noise); the palette against the brand's (ΔE, the script). For harmony, name what isn't resolved:
  "not quite harmonious yet: the accent fights the ground" beats "something's off".
- **Brand:** write its own principles, 3–5 lines in its words, and reuse them in briefs and critiques (Superside).

## Legibility and accessibility

Can everyone read it at the size it is really seen? Lidwell lists legibility; WCAG sets the floor.

- **Apply**
  - Text 4.5:1, large text 3:1, meaningful graphics 3:1 (WCAG 2.2, standard); never colour alone to
    carry meaning (NN/g; WCAG). Simple letterforms when small, display faces only large; text over a
    picture sits on a plate, a darkened area or a clean patch.
  - Test at the delivery size: a feed thumbnail, a 16–32 px favicon, the 98 px profile circle (sizes in
    `layout-and-small-sizes.md` and `logos-and-identity.md`).
  - Signal-to-noise: every element that doesn't carry the message dilutes the one that does (Lidwell).
- **Fails:** a display face small; text across a busy area; red and green carrying meaning; thin strokes lost.
- **Spot it:** the small-size views, the OCR read, per-word contrast, a colour-blind simulation.

## Gestalt: why the principles work

Descriptive laws of how the eye groups what it sees. The standard review (Wagemans et al. 2012) finds the
classic laws well documented, proximity even quantified; Prägnanz is a real tendency, loosely defined.

| Law | What the eye does | Evidence | Use it |
|---|---|---|---|
| Proximity | Near things form a group | strong; quantified (~1.5 ratio) | Group by gaps first; mark and name closer than the clear space |
| Similarity | Alike in colour, size, shape = same role | strong; colour and size beat shape (Lidwell) | Same role, same style; roles by colour or size, not shape alone; same easing = same family in motion |
| Closure | Gaps are completed into wholes | strong; can override continuation | Striped or partial marks whose gaps survive the smallest size; a stroke draw-on lets the eye close the shape early |
| Continuity | Smooth lines and curves are followed | strong | Leading lines to the focal point; motion on arcs; same travel direction across cuts |
| Figure/ground | Convex, small, enclosed, symmetric, lower regions become figure | strong; cues combine | Separate subject from ground in value; negative-space marks; no accidental flips |
| Common region | A shared boundary groups | strong; can override others (NN/g) | Cards, badges, emblem logos; box only what space can't group |
| Uniform connectedness | Connected things group | moderate; a limit case of proximity | Ligatures, connector lines; linked (parented) layers in motion |
| Common fate | Things moving or changing brightness together group | strong | Motion's strongest grouping cue: stagger to separate, move together to unite |
| Synchrony | Things changing at the same moment group | disputed | Don't rely on it alone |
| Symmetry | Symmetric arrangements read as one stable figure | classic | Centred, mirrored layouts read formal; symmetric marks are easy to remember |
| Prägnanz | Perception settles on the simplest structure | real tendency, vague | Simple convex silhouettes; end motion on the simplest stable pose |

- Cues add up (proximity + similarity; Wagemans 2012). When spacing or boxes disagree with colour,
  spacing and boxes usually win. An image that flips between readings suits a puzzle, not a mark (IxDF).
- "Focal point" is not a Gestalt law: it is the von Restorff isolation effect, so it lives under emphasis.
- Logos (Henderson & Cote 1998): marks with a professional, positive image are moderately elaborate,
  fairly natural and harmonious; the three dimensions held across the West, Asia and Russia in a follow-up.

## Folk vs evidence

> **Folk or weak: never argue a design with these**
> - **Golden ratio** (folk): reviews (Green 1995) find the evidence weak and inconsistent; Boselie 1992
>   found no preference between 1.5 and 1.618; Davis & Jahnke 1991 found squares preferred; a 2021
>   eye-tracking study found a slight lean (53%). Use ratios for consistency, not as proof.
> - **Rule of thirds** (folk as a beauty rule): Amirshahi 2014 found a minor role, if any, in large sets
>   of highly rated photos and paintings. A placement habit, nothing more.
> - **Z-pattern, Gutenberg diagram** (folk): no eye-tracking support (NN/g). **60-30-10, named
>   type-scale ratios** (convention); **"highlight at most 10%"** (unverified); **"balanced = liked"** (mixed).
>
> **Real evidence: lean on these.** Gestalt grouping (the proximity ratio, common region, common fate,
> closure; Wagemans 2012); WCAG contrast and flash thresholds; eye tracking (strong cues override scan
> paths; F-pattern for unformatted text; NN/g); the von Restorff effect; Henderson & Cote on logos.

## Critique and process

**Order.** Settle principles top-down, as SKILL.md's table does (hierarchy first, unity last). Superside
runs hierarchy → emphasis → contrast and white space → balance; Williams teaches proximity, alignment,
repetition, contrast. Both put structure before polish; colour and texture go last, checked in greyscale
and at the final size (practitioner).

**Critique.**
- Agree the objective first and tie every comment to it; turn an opinion into a question about the
  objective; keep fixing apart from critiquing; give positives too (NN/g). Ask which elements serve the
  objective, whether they work, why or why not (after Connor & Irizarry). Taste is not the measure.
- Name the failing principle and where ("the weight is all left", never "something's off"), in the
  brand's own principle words when it has them. AI-made images fail visibly on hierarchy, focal points
  and value contrast (Superside): naming the principle makes the next prompt specific.
- Quick tests: first read (2 s), blur, greyscale, smallest size, mirror, colour-blind; they check composition, not real viewers.
- Each finding: principle → where → what (measured where possible) → evidence → severity → one fix
  (SKILL.md step 4 has the template; `checks-and-critique.md` the gates).

| Principle | Rule of thumb | Commonest failure | How to spot it |
|---|---|---|---|
| Hierarchy | One level-1 item; ≤3 sizes, ≤2 large (NN/g) | Equal weights; an accidental ranking | First-read test; blur at 3 radii |
| Emphasis | One focal point, different on one strong dimension | Rivals; four things emphasised | Heat-map peak on target; largest blur |
| Contrast | Big differences; text 4.5:1, large 3:1 (WCAG) | Timid steps; hue without value | Greyscale; per-word ratio; colour-blind sim |
| White space, figure/ground | Most space to the most important | Inconsistent gaps; leftover corners; figure flips | Squint; quiet share; invert the mark small |
| Proximity | Inner gap ≤ outer ÷ 1.5 | Equal spacing; caption between two things | Measure the gaps |
| Alignment | Shared edges; one alignment per block | Near-misses; centred mixed with left | Guides through edges; orphan edges |
| Common region | Box only what space can't group | Box-in-box clutter | Remove a box: does the group hold? |
| Balance | Weight = area × contrast × saturation × isolation | One corner heavy by accident | Weight centre vs frame centre; mirror |
| Proportion, scale | 3 steps; one ratio repeated | Near-equal sizes; icon a little too big | Count sizes; does the step repeat? |
| Repetition, rhythm, pattern | Same role, same style; interval sets pace | Near-duplicate tokens; pattern mush | Token inventory; set side by side; small view |
| Movement | Strong cues lead to the next item | Gaze out of frame; dead end | Heat-map peaks in order; trace lines and gazes |
| Unity, variety | Vary 1–2 dimensions, hold the rest | All different, or all the same | Count the varying dimensions |
| Harmony | Parts fit (Henderson & Cote) | One part from another system | Name what isn't resolved |
| Legibility | Delivery size; WCAG; never colour alone | Display face small; text on a busy ground | Small views; OCR; per-word contrast |

## Sources

- Superside, The 13 Principles of Design (2026): https://www.superside.com/blog/principles-of-design-guide
- NN/g (nngroup.com/articles/…): principles-visual-design · visual-hierarchy-ux-definition · gestalt-proximity ·
  common-region · design-critiques · f-shaped-pattern-reading-web-content
- Wagemans et al. 2012, a century of Gestalt: https://pmc.ncbi.nlm.nih.gov/articles/PMC3482144
- IxDF, Gestalt principles: https://ixdf.org/literature/topics/gestalt-principles
- Adobe Express, 8 basic principles: https://www.adobe.com/express/learn/blog/8-basic-design-principles-to-help-you-create-better-graphics
- Lidwell et al., UPOD (WPI summary): https://web.cs.wpi.edu/~dcb/courses/CS3041/UPOD.html
- Henderson & Cote 1998, logo guidelines: https://newion.uwinnipeg.ca/~ssingh5/Lm/logo-guide.pdf
- Hübner & Fillinger 2016, balance: https://pmc.ncbi.nlm.nih.gov/articles/PMC4786554
- Green 1995, golden section: https://journals.sagepub.com/doi/10.1068/p240937 · review incl. Boselie,
  Davis & Jahnke: https://www.uv.es/revispsi/articulos2.16/5Vico.pdf
- Amirshahi et al. 2014, rule of thirds: https://uniklinikum-jena.de/anatomie1_media/Inhalte/AmirshahiARTP2014-font-1.pdf
- WCAG 2.2, contrast minimum: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- Connor & Irizarry, Discussing Design ch. 2: https://www.oreilly.com/library/view/discussing-design/9781491902394/ch02.html
