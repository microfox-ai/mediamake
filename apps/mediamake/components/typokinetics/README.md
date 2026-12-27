# Typokinetics

A public page at `/typokinetics`: a place to pick the look and feel of a song's lyrics. Three kinds of
look are browsed, each one drawn live on its card, the most starred first. A card opens its look in the
page's view (never a popup), with its settings on the left and **+ Add to cart** at the top. A star
keeps a look, every cart item takes a note on how it is meant to be used, and the cart copies as one
prompt for an AI. The page works signed out: the cart, the settings changed on a look, the person's own
font mixes and what looks are tried in (a font, their words, a frame) are kept in the browser. Only a
star leaves it, for a signed-in member (Stars, below).

```
┌ ← Typokinetics   [ Search word effects…  / ]                                   (Cart 3 on a phone) ┐
├──────────────────────────────────────────────────────────────────────┬───────────────────────────┤
│ [Word effects 64 | Layouts 28 | Font mixes 21]  [☆ Starred 4]        │ Cart · 3 looks      Empty │
│                          [Each look's own font ▾] [Your words]       │ WORD EFFECTS · 1          │
│ (All) (Entrance 16) (On screen 6) (Material 14) …           12 of 64 │  Chant Glow            ×  │
│ ┌────────┐ ┌────────┐ ┌────────┐                                     │  [ your note…          ]  │
│ │ live★12│ │ live ★3│ │ live ☆ │   a card: the look drawn live,      │ LAYOUTS · 1               │
│ └────────┘ └────────┘ └────────┘   its stars, its name (opens it),   │  Four lines in a box   ×  │
│ Name   [+ Add]  …                  the line about it, + Add          │  [ your note…          ]  │
│                                                                      │ NOTE ON ALL OF IT         │
│                                                                      │ [Copy prompt] [Read it]   │
└──────────────────────────────────────────────────────────────────────┴───────────────────────────┘
 Under 1024 px wide the cart is a sheet, opened from the Cart button in the header.

 A look, open (in place of the list; the cart stays):
┌ ← Word effects   ‹ 11 of 64 ›                                  [★ Starred 12] [ + Add to cart ]    ┐
├───────────────────────┬──────────────────────────────────────────────────────────────────────────┤
│ TRY IT IN (not copied)│ Chant Glow  (Word effects) (On screen)                                   │
│  Font [Lobster ▾] ×   │ ┌──────────────────────────────────────────────────────────────────────┐ │
│  Frame (layouts only) │ │                the look, playing, with these settings                │ │
│  Your words [      ]  │ └──────────────────────────────────────────────────────────────────────┘ │
│ SETTINGS   Reset all  │ Your note [ … ] (once it is in the cart)                                 │
│  Size ───●──  140     │ The line about it                                                        │
│  Glow · Radius ─●─    │ WHAT THE AI IS TOLD                                                 Copy │
│  …                    │ its prompt, with the settings changed on it                              │
└───────────────────────┴──────────────────────────────────────────────────────────────────────────┘
 On a phone: the picture, then the settings, then the words; + Add to cart stays at the top.
```

## The three kinds

| Kind | What it is | Where it comes from | How its card draws |
| --- | --- | --- | --- |
| Word effects | How a word arrives, what it does on screen, what it is made of | The shelf's styles (`apps/studio/src/typokinetics/<id>/`) whose `lead` trait is not `layout` | The style itself, live (`StylePicture`) |
| Layouts | How the transcript is cut into shots; where the words of a shot sit and how big they are | The plain layouts in `lib/typokinetics/layouts.ts`, then the shelf's styles whose `lead` is `layout` (filter word "Styled") | Plain layouts: SVG words placed by the layout's own `plan` (`LayoutStage`). Styled: the style, live |
| Font mixes | One font, a hero font with a normal one, or a group that takes turns from shot to shot | `lib/typokinetics/font-mixes.ts`, and the mixes the person builds (Build your own mix) | A few words set in the mix's faces (`FontSpecimen`) |

**Word by word** (a button on the Word effects tab, `?words=one`) shows only the effects made for one
word at a time: the styles that set a single word, or its letters, in the middle of the frame, and the
ones in `A_WORD_A_SCREEN` (`catalog.ts`), which set whole lines but are shown and picked a word a screen
(Comet Streak with every word as its hero word, Letter Scatter, Boiling Block): their sample lines are
cut into words. They carry the tag "word by word", so a search finds them too.

A style is one look, except the ones in `BOTH_TABS`: Boiling Block is a word effect (its boiling
outlines, a word a screen) and a layout (its rows that fill the frame).

Three looks come from one rap lyric video and are meant to be picked together or apart: the layout
**Strike Impact** (a styled layout, drawn by its style, with its rule written out in full in
`STYLED_RULES`, `layouts.ts`), the word effect **Racing Metal** (the strike on hero words) and the font
mix **Racing Metal**.

A plain layout's card rests on its first shot and plays under the pointer; a style's card shows a still
and plays under the pointer too.

Every look carries a **prompt** (`Look.prompt`, `lib/typokinetics/catalog.ts`): what an AI needs to
read to build it. A plain layout's prompt is written by hand with five fixed parts (Shots, Arrangement,
Size, Timing, Fits), and where a layout needs them, how a shot is split into rows, what is never
shown and what was measured on the video it came from; a style's is its card's line and its trait words, with a sentence saying which
part of the style is being picked (its word effect, or its layout); a font mix's names every face and
the rule for using them. The open look shows it under "What the AI is told".

## Trying a look (never copied)

What a look is tried in is the page's, the same in the list's toolbar and in an open look (`TryIn.tsx`).
None of it is kept in a cart item or written into the prompt.

- **Font** (the editor's `FontPicker`: every Google font, each row in its own face, hover to try). It
  sets the font of every plain layout and of every style that has a font option (45 of the 63; the
  style's font options are set through its score ref, `styleRef` in `catalog.ts`). A style that draws
  its own lettering says "Own lettering"; while a font is tried, **Hide own lettering** in the toolbar
  leaves those out of the list, so every card shows the font. Font mixes always show their own faces.
  The fonts of a video are picked as a font mix: the prompt says to use only the cart's font mixes, or
  that none was picked.
- **Your words**: lines typed here (a line a row, 12 at most) replace each look's sample lines; they
  are timed evenly (`linesFromText`, `lib/typokinetics/lines.ts`).
- **Frame** (an open plain layout): wide 16:9, tall 9:16 or square.

**Reset everything here**, at the top of an open look's sidebar, puts the look back as it came: its
settings (or a font mix's faces), and no font or frame of the person's. The typed words stay.

## Settings (copied when changed)

`lib/typokinetics/settings.ts`, `SettingControls.tsx`. An open look has its settings on the left, and
its picture is drawn with them at once.

- A **style** has the options its card lists (numbers as sliders, choices, switches, colours, text),
  grouped by their first word (`glow.radius` under Glow). Its font options are left out: the font it is
  tried in covers them.
- A **plain layout** has Text size (50 to 160 % of what the layout gives its words), Up or down (30 %
  of the frame's height either way) and Capitals; `tuneShots` in `layouts.ts` applies them and keeps
  every word inside the frame.
- A **font mix** has its faces instead: font, weight, italic, capitals. A changed mix is a mix of the
  person's own, kept under My own when it is added to the cart.

Only a value that differs from the look's own is kept (by the look's key, in the browser). The cart's
prompt lists them under the look: "Settings I changed on it (build it with these)", each with the
look's own value beside it.

## Stars

`lib/typokinetics/stars.ts` (rules), `stars-store.ts` (Mongo, collection `typokinetics_stars`),
`app/api/catalog/typokinetics-stars/route.ts`. Each card shows how many members starred its look, and
every list is in that order, the most starred first; looks with as many stars keep the shelf's order.
The order is taken when the page loads and when the tab changes, so a card does not jump away under
the pointer when it is starred.

- Signed in: a star is kept on the account (the look's key, the account's id, the time) and counts for
  everyone at once. Nobody sees who starred what.
- Signed out: a star is kept in the browser, shows as one more on that browser only, and is sent at the
  next visit signed in (so is a star taken away).
- A star on a mix of the person's own stays in the browser: it is not on the shelf.
- When the counts can't be read, the page still works from the browser's own stars.

## The cart

`lib/typokinetics/cart.ts`. An item is a look's key (`<kind>/<id>`), its name, the note, and its prompt
as it was when added (used only when the shelf no longer has the look). It never holds the font the
look was tried in. `cartPrompt` writes the whole cart as Markdown: a heading, what the picks are for, a
line on fonts (only the cart's font mixes, or none picked), then each kind's picks (word effects,
layouts, font mixes) with the person's note before the look's own prompt and the settings changed on
it after, then the note on all of it. A note wins over a description, and two picks of one kind with no note tell the
AI to ask. Copy prompt copies it; when the browser refuses, the same text opens in a dialog to copy by
hand. A cart holds 40 looks at most.

## The link

`?tab=layout|fonts` (word effects when absent), `?q=`, `?group=<filter word>`, `?starred=1`,
`?words=one` and
`?open=<kind>/<id>`, which opens that look in the view (on its own tab). A link from the page as it was
(`?style=<id>`) opens that style's look. `/lyric-maker` still redirects here.

## Files

| File | What it holds |
| --- | --- |
| `TypokineticsWorkspace.tsx` | The page: header and search, tabs, Starred, filter words, the grid or the open look, the cart beside it or in a sheet |
| `selector-store.ts` | The page's state (zustand): the styles' engine and the compiled card preview, tab, search, the open look, settings, stars and their counts, cart, own mixes, the link, the browser's storage |
| `LookCard.tsx`, `LookView.tsx` | A look as a card, and open in the view |
| `TryIn.tsx`, `SettingControls.tsx` | What a look is tried in (font, words, frame), and its settings |
| `StylePicture.tsx`, `live-cards.ts` | A shelf style drawn live: a still for every card in view (24 at most, the first cards first) and 1 player |
| `LayoutStage.tsx`, `FontSpecimen.tsx`, `measure.ts` | The plain previews, and what they share (text width, a looping clock, in view) |
| `FontMixBuilder.tsx` | Build your own mix |
| `CartPanel.tsx`, `CopyByHand.tsx` | The cart, its prompt and copying |
| `lib/typokinetics/{lines,layouts,font-mixes,catalog,cart,settings,stars}.ts` | The data and rules, each with its test |
| `lib/typokinetics/stars-store.ts`, `app/api/catalog/typokinetics-stars/route.ts` | Where stars are counted |

The styles' code is compiled in the browser, as before: from the repo on `next dev`
(`/api/dev-lyrics`), else from the site's copy of the engine (`public/engine`, built by
`node tools/typokinetics.mjs engine`); `?engine=site` on `next dev` uses the site's copy. When neither
is there, the cards show each style's name on its colour and the page says so.

## What the page no longer does

Until 2026-12 the page played a whole song with a style per section (the score) and saved the result
as a look or as a project's `video/type.json`. That is gone from the page: no transcript picker, no
player, no score, no saved looks, no references tab. `lib/typokinetics/type-file.ts` and `score.ts`
stay because the editor's dev route still checks a `type.json` it is asked to write, and
`references.ts` with `references.json` stay as the study's checked record; nothing on the page reads
them.

## Limits

- The preview is each look on its own. The combination (this effect, in that layout, in those fonts)
  is what the prompt asks an AI to build; the page does not play it.
- A plain layout is drawn with no effect and in one face, so it shows the cut into shots and the
  placing, not a finished frame.
- The cart and the settings live in one browser. They are not on the account and do not follow the
  person; a signed-in member's stars do.
- A style's settings are its card's options as they are: a few only show on words or parts the sample
  lines do not have.

## Tests

From `apps/mediamake`:

```bash
npx --yes tsx@4 --test "lib/typokinetics/*.test.ts"
```

```bash
npx eslint components/typokinetics lib/typokinetics app/api/catalog/typokinetics-stars
```

Every plain layout is checked on a wide and a tall frame over five sets of lines: every word placed
once and in order, shots that follow each other, nothing outside the frame, no two words of a shot
overlapping, and the same again made bigger, smaller, lifted and lowered. Every font mix is checked
against Google Fonts (the family, the weight, the italic). Every style's settings are checked to fit
their own controls.
