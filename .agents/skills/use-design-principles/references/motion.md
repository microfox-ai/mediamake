# Motion: logo reveals, intros, end screens and stings

How to make a mark move on purpose, and how to check it from stills. The eye's path through a still is
`principles.md` › 9 Movement; this file is about things that really move. Trust tags as in
`principles.md`: (standard), (research), (practitioner), (folk).

**Contents:** [Rules](#the-rules-that-matter-most) · [Disney's 12](#disneys-12-for-idents) ·
[Durations and easing](#durations-and-easing) · [Offset, masking, transformation](#offset-masking-transformation) ·
[Brand guides](#motion-identity-in-brand-guides) · [Lengths](#lengths-intros-stings-lower-thirds) ·
[End screens](#youtube-end-screens) · [Flashes](#flashes-and-access) · [Checking](#checking-motion-from-stills) · [Sources](#sources)

## The rules that matter most

1. **One hero action at a time**, ending on the simplest stable form, the logo at rest (Disney staging;
   Prägnanz). Hold the final logo frame ≥1.5 s; never show the logo under 1 s (Atlan, practitioner).
2. **Ease in to rest, accelerate out**: entrances decelerate, exits accelerate, on-screen moves use a
   standard curve (Material; Carbon). Linear movement looks unnatural on anything organic (Carbon).
3. **Duration grows with distance and area**; exits a little shorter than entrances (Material).
4. **Stagger what must read as separate; move together what is one** (common fate, research).
5. **One sanctioned reveal per brand**, the rest banned; one cinematic ident, one everyday (GitLab; Atlan).
6. **No more than 3 flashes in any second** (WCAG 2.3.1, standard). **Hook before logo** in an intro.

## Disney's 12 for idents

Johnston and Thomas's 12 principles (*The Illusion of Life*, 1981) apply to type, logos and objects as
much as to characters. Weight: how much each matters in a logo reveal, intro or end screen.

| Principle | In an ident | Weight |
|---|---|---|
| Timing | Frames per move set mass and mood: a heavy, calm brand moves slower; a playful one snaps | core |
| Slow in, slow out | Ease into every rest pose; constant speed reads as mechanical | core |
| Anticipation | A short gather, counter-move or squash before the main move; brief, or it reads as a stall | core |
| Staging | One idea at a time, on a clean ground, framed so it is unmistakable | core |
| Follow-through, overlapping action | Parts settle at different times (the name lands a few frames after the mark; a flare settles last) | core |
| Appeal | The motion has the brand's character, the same personality as the still identity | core |
| Pose to pose | Build reveals from key poses (start, anticipation, overshoot, rest), eased between | core (method) |
| Arcs | Organic marks travel on curves; mechanical or tech marks may move straight | often |
| Exaggeration | Push the key pose slightly past rest (an overshoot) so it reads at speed and small size | often |
| Secondary action | A glint, particles, a background drift: supports the hero move, never competes | sometimes |
| Squash and stretch | Mass and elasticity for playful brands; keep the volume, never distort the lock-up at rest | sometimes |
| Solid drawing | Dimensional marks keep volume, perspective and light direction through a turn | sometimes |

## Durations and easing

| Source | Durations | Note |
|---|---|---|
| Material (M1) | ~300 ms mobile; 375 ms large or full-screen; enter 225, exit 195 ms; tablet +30%, wearable −30%, desktop 150–200 ms | over 400 ms feels slow *for UI* |
| Material 3 tokens | short 50–200 · medium 250–400 · long 450–600 · extra-long 700–1000 ms | longer for more area or travel |
| IBM Carbon | fast 70/110 · moderate 150/240 · slow 400/700 ms | productive (subtle, tasks) vs expressive (rare, significant) |
| Brand guides | icon motion 0.65 s (GitLab); about 0.5–1 s per move in a reveal | practitioner |

An ident is an expressive moment, not UI: big full-frame moves sit at the slow end (700–1000 ms) or
beyond. UI timing (under 400 ms) suits small labels and buttons; a lower third fades slower (below).

| Easing (cubic-bézier) | Material M1 | Material 3 | Carbon productive | Carbon expressive |
|---|---|---|---|---|
| Move on screen | 0.4, 0, 0.2, 1 | 0.2, 0, 0, 1 | 0.2, 0, 0.38, 0.9 | 0.4, 0.14, 0.3, 1 |
| Enter (decelerate) | 0, 0, 0.2, 1 | 0, 0, 0, 1 · emphasised 0.05, 0.7, 0.1, 1 | 0, 0, 0.38, 0.9 | 0, 0, 0.3, 1 |
| Exit (accelerate) | 0.4, 0, 1, 1 (sharp, may return: 0.4, 0, 0.6, 1) | 0.3, 0, 1, 1 · emphasised 0.3, 0, 0.8, 0.15 | 0.2, 0, 1, 0.9 | 0.4, 0.14, 1, 1 |

- One brand's documented pair: enter 0.33, 1, 0.68, 1; exit 0.32, 0, 0.67, 0 (Atlan). Linear only for
  non-stylised change, such as a steady loop (M3). Exits 15–25% shorter than entrances (derived, 225/195).
- Springs (M3): position and scale use a damping ratio of 0.9 (a small overshoot) at stiffness 1400 / 700
  / 300 (fast / default / slow); colour and opacity use 1, never overshooting. A spring set by a damping
  *coefficient* (Remotion's `spring()`, for one): ratio = damping ÷ (2 × √(stiffness × mass))
  (checked against Remotion's own spring code). Carry the ratio across, not the stiffness: each
  system measures stiffness in its own time units.
- Frames: 1 frame = 40 ms at 25 fps, 33 ms at 30. At 30 fps, 300 ms ≈ 9 frames, 1.5 s = 45 (38 at 25).

## Offset, masking, transformation

UX in Motion (Willenskomer 2017) names 12 principles; four do most of the work in an ident:

- **Offset and delay**: things moving together but starting a few frames apart read as related yet
  distinct, so the offset shows hierarchy. Stagger in the brand's order: mark, then name, then tagline.
- **Masking**: reveal through a shape, a wipe or a stroke draw-on. With closure the eye completes the
  mark before the last frame, so the reveal reads early.
- **Transformation**: one form morphs into another (a dot or simple shape into the mark).
- **Parenting**: child layers follow a parent and read as one object (uniform connectedness).

**Common fate.** Whatever moves, or changes brightness, together reads as one object (Wagemans 2012,
research). Parts of one unit move together; distinct parts start on different frames; one easing and
duration mark a family, the hero gets its own. No source gives a stagger step: make it visible frame to frame.

## Motion identity in brand guides

- **GitLab:** one logo reveal in video, a stroke trace on a standard ease-in-out; fades, scale-ins and
  entries from off-frame banned. Icon motion 0.65 s. Lower thirds 1 s in, 4–5 s hold, 1 s out. Drifts
  limited to 2–5% of scale or position; no diagonal moves; a separate expressive ease overshoots and snaps back.
- **Atlan:** two named logo animations, one cinematic (launches, hero intros), one everyday (outros,
  social). Final frame held ≥1.5 s; the logo never shown under 1 s; the curves above; no custom logo
  animations outside the system; no handles or QR codes on the closing card.
- **Google:** its dots travel geometric arcs with consistent paths and timing and a set of snappy curves.

Write a kit's motion section in numbers, rebuildable in code: the named animations, durations, bézier
values, the hold rule, banned reveals, lower-third timing, where the sting's accent lands.

## Lengths: intros, stings, lower thirds

No platform sets an intro length, and no study ties ident length to retention: these are habits.

| Thing | Length | Trust |
|---|---|---|
| Channel intro or bumper | 3–5 s, 8 s at most, after the opening hook | practitioner/folk |
| Brand sting (video) | 2–5 s; 3–4 s as a start | folk |
| Social video | 0.5–1.5 s; a Reel 0–2 s | folk |
| Shorts | no separate intro, or a logo pop under 1 s; a persistent element carries the brand | practitioner |
| Sonic sting | about 3 s (Netflix's ta-dum, Intel's five notes); 3–5 s typical | practitioner |
| Lower third | 1 s in, 4–5 s hold, 1 s out (GitLab) | practitioner |

A 3–5 s ident (practitioner, derived): 0.3–0.5 s anticipation → 1–2 s build (stroke trace, assembly or
morph, eased) → ≥1.5 s hold on the full lock-up → about 0.3 s exit. The sting's accent lands on the
lock frame, where the logo comes to rest.

## YouTube end screens

**Rules (standard, YouTube Help):** the last 5–20 s of a video at least 25 s long; up to 4 elements on
16:9, fewer on other shapes (video, playlist, subscribe, channel; link for Partner Program members); a
custom element image ≥300×300; each element with its own start and end. The watermark and card teasers
are hidden meanwhile. Not shown on made-for-kids videos, YouTube Music or Kids, 360° video or mobile web
(iPad aside); viewers can hide it, and it may render differently than designed. No safe-area pixels.

**Design (practitioner):** a 20 s plate: calm moving background, the logo (the watermark is hidden), empty
element zones with nothing baked under them, ≥5% from the edges; a person checks it against Studio's template.

## Flashes and access

- WCAG 2.3.1 (Level A, standard): nothing flashes more than 3 times in any 1 s, unless under the general
  and red flash thresholds; concurrent flashes count by their combined area. 2.3.2 (AAA): none above 3/s.
- A flash on every beat breaks the limit above 180 BPM (3 per second; derived). Avoid full-frame strobes
  and saturated red flashes. Offer a reduced or static alternative (Carbon): the last frame works as a still.

## Checking motion from stills

The skill measures stills, not film (SKILL.md › 3). Pull frames with
`ffmpeg -ss <seconds> -i <video> -frames:v 1 <frame>.png`, or render a still at a frame from the code.

| Frame | Check |
|---|---|
| First frame | works as a still (a preview or thumbnail); nothing half-drawn by accident |
| Anticipation peak | short; reads as a gather, not a stall |
| Lock frame (where the logo lands) | overshoot settles within a few frames; the sting's accent lands here |
| Rest frame (≥1.5 s into the hold) | the full lock-up, still and readable; run the still checks (`--kind=logo` or `frame`) |
| End screen at rest | element zones empty, logo present, margins kept |
| Consecutive frames around each move | the step between positions shrinks into an arrival and grows into an exit; equal steps on an organic move = linear, a failure |

Then count: logo on screen ≥1 s; final hold ≥1.5 s; distinct parts not starting on the same frame;
colour and opacity never overshooting; big moves longer than small ones; ≤3 large brightness jumps a second.

## Sources

- Twelve basic principles of animation: https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation
- Material (M1): https://m1.material.io/motion/duration-easing.html · IBM Carbon: https://carbondesignsystem.com/elements/motion/overview/
- Material 3 motion tokens: https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md
- UX in Motion manifesto: https://uxmag.com/articles/creating-usability-with-motion-the-ux-in-motion-manifesto
- Wagemans et al. 2012 (common fate): https://pmc.ncbi.nlm.nih.gov/articles/PMC3482144
- WCAG 2.2, three flashes: https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html
- GitLab motion: https://design.gitlab.com/brand-design/motion · Atlan motion: https://atlan.com/brand/motion.md
- Google identity: https://design.google/library/evolving-google-identity
- YouTube Help, end screens: https://support.google.com/youtube/answer/6388789
- Intro length (vendor): https://www.renderforest.com/blog/how-long-should-youtube-intro-be · https://autoae.online/blog/logo-sting
- Sonic logos: https://marketplace.org/2022/01/03/the-strategy-behind-sonic-logos-like-netflixs-startup-chime
