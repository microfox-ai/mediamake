# Typokinetics

A public page at `/typokinetics`: a place to pick the look and feel of a song's lyrics. Three kinds of
look are browsed, each one drawn live on its card. A star keeps a look, **+ Add** puts it in the cart,
every cart item takes a note on how it is meant to be used, and the cart copies as one prompt for an AI.
The page works signed out and sends nothing anywhere: stars, the cart, the person's own font mixes and
the preview's font and words are kept in the browser.

```
┌ ← Typokinetics   [ Search word effects…  / ]                                   (Cart 3 on a phone) ┐
├──────────────────────────────────────────────────────────────────────┬───────────────────────────┤
│ [Word effects 64 | Layouts 28 | Font mixes 21]  [☆ Starred 4]        │ Cart · 3 looks      Empty │
│                          [Each look's own font ▾] [Your words]       │ WORD EFFECTS · 1          │
│ (All) (Entrance 16) (On screen 6) (Material 14) …           12 of 64 │  Chant Glow            ×  │
│ ┌────────┐ ┌────────┐ ┌────────┐                                     │  [ your note…          ]  │
│ │ live ☆ │ │ live ☆ │ │ live ☆ │   a card: the look drawn live,      │ LAYOUTS · 1               │
│ └────────┘ └────────┘ └────────┘   a star, its name (opens it),      │  Four lines in a box   ×  │
│ Name   [+ Add]  …                  the line about it, + Add          │  [ your note…          ]  │
│                                                                      │ NOTE ON ALL OF IT         │
│                                                                      │ [Copy prompt] [Read it]   │
└──────────────────────────────────────────────────────────────────────┴───────────────────────────┘
 Under 1024 px wide the cart is a sheet, opened from the Cart button in the header.
```

## The three kinds

| Kind | What it is | Where it comes from | How its card draws |
| --- | --- | --- | --- |
| Word effects | How a word arrives, what it does on screen, what it is made of | The shelf's styles (`apps/studio/src/typokinetics/<id>/`) whose `lead` trait is not `layout` | The style itself, live (`StylePicture`) |
| Layouts | How the transcript is cut into shots; where the words of a shot sit and how big they are | The plain layouts in `lib/typokinetics/layouts.ts`, then the shelf's styles whose `lead` is `layout` (filter word "Styled") | Plain layouts: SVG words placed by the layout's own `plan` (`LayoutStage`). Styled: the style, live |
| Font mixes | One font, a hero font with a normal one, or a group that takes turns from shot to shot | `lib/typokinetics/font-mixes.ts`, and the mixes the person builds (Build your own mix) | A few words set in the mix's faces (`FontSpecimen`) |

Every look carries a **prompt** (`Look.prompt`, `lib/typokinetics/catalog.ts`): what an AI needs to
read to build it. A plain layout's prompt is written by hand with five fixed parts (Shots, Arrangement,
Size, Timing, Fits); a style's is its card's line and its trait words, with a sentence saying which
part of the style is being picked (its word effect, or its layout); a font mix's names every face and
the rule for using them. The look's dialog shows it under "What the AI is told".

## Seeing a look your way

- **Font** (the editor's `FontPicker`: every Google font, each row in its own face, hover to try). It
  sets the font of every plain layout and of every style that has a font option (50 of the 75; the
  style's font options are set through its score ref, `styleRef` in `catalog.ts`). A style that draws
  its own lettering says "Own lettering". Font mixes always show their own faces.
- **Your words**: lines typed here (a line a row, 12 at most) replace each look's sample lines; they
  are timed evenly (`linesFromText`, `lib/typokinetics/lines.ts`).

## The cart

`lib/typokinetics/cart.ts`. An item is a look's key (`<kind>/<id>`), its name, the note, the font it
was seen in, and its prompt as it was when added (used only when the shelf no longer has the look).
`cartPrompt` writes the whole cart as Markdown: a heading, what the picks are for, then each kind's
picks (word effects, layouts, font mixes) with the person's note before the look's own prompt, then
the note on all of it. A note wins over a description, and two picks of one kind with no note tell the
AI to ask. Copy prompt copies it; when the browser refuses, the same text opens in a dialog to copy by
hand. A cart holds 40 looks at most.

## The link

`?tab=layout|fonts` (word effects when absent), `?q=`, `?group=<filter word>`, `?starred=1` and
`?open=<kind>/<id>`, which opens that look's dialog. A link from the page as it was (`?style=<id>`)
opens that style's look. `/lyric-maker` still redirects here.

## Files

| File | What it holds |
| --- | --- |
| `TypokineticsWorkspace.tsx` | The page: header and search, tabs, Starred, the preview's font and words, filter words, the grid, the cart beside it or in a sheet |
| `selector-store.ts` | The page's state (zustand): the styles' engine and the compiled card preview, tab, search, stars, cart, own mixes, the link, the browser's storage |
| `LookCard.tsx`, `LookDialog.tsx` | A look as a card, and opened |
| `StylePicture.tsx`, `live-cards.ts` | A shelf style drawn live; at most 8 stills and 1 player at a time |
| `LayoutStage.tsx`, `FontSpecimen.tsx`, `measure.ts` | The plain previews, and what they share (text width, a looping clock, in view) |
| `FontMixBuilder.tsx` | Build your own mix |
| `CartPanel.tsx`, `CopyByHand.tsx` | The cart, its prompt and copying |
| `lib/typokinetics/{lines,layouts,font-mixes,catalog,cart}.ts` | The data and rules, each with its test |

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
- Stars and the cart live in one browser. They are not on the account and do not follow the person.

## Tests

From `apps/mediamake`:

```bash
npx --yes tsx@4 --test "lib/typokinetics/*.test.ts"
```

```bash
npx eslint components/typokinetics lib/typokinetics
```

Every plain layout is checked on a wide and a tall frame over five sets of lines: every word placed
once and in order, shots that follow each other, nothing outside the frame, no two words of a shot
overlapping. Every font mix is checked against Google Fonts (the family, the weight, the italic).
