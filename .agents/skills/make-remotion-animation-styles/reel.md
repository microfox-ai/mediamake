# The reel

A short vertical video that shows every style of the shot in turn, with a list that fills in as it
goes. Read this when the user wants the reel, not only the clips.

## What is on screen

| Part | Where | What it does |
|---|---|---|
| Background | the whole frame | One calm colour (cream unless the channel's brand kit says otherwise), so the cards carry the colour |
| Title | top | Two lines: the count and whose styles they are, then what they are ("10 …", "Animation styles"). A small badge beside it when the brand has one |
| List | left | The styles, numbered. Each name fades in when its card appears, and stays |
| Card | right | A bordered window in the shot's own aspect. It shows one style's clip and wipes to the next |
| End card | the whole frame | The call to action in the user's words, over slowly moving tiles of every clip |

Every word sits inside the text-safe zone (`safeZone` in the engine: x 60–960, y 250–1500 on
1080×1920). The list and the card share the width between them, so the longest style name sets the
list's text size.

## Timing

- **A card is 2 seconds** unless the user asks for longer. Ten styles is then 20 seconds of cards.
- **Each clip starts about a second before the shot's key moment**, so the key moment lands just under
  a second into its card (a card that starts at the clip's key moment minus 0.95 s). The viewer sees
  the wind-up, the hit and the start of the reaction, never the shot's quiet opening.
- **The title is on screen from the first frame**, and the first card with it: no empty lead-in.
- **The end card holds about 4 seconds**, long enough to read the call to action twice.
- The reel's length is the cards plus the end card, and a second or two of lead-in when the voice
  needs it for its opening line. Work the length out before the voice is made: the voice has to fit it.

## Sound

- **Voice:** an opening line that says the title, each style's name as its card appears, and a closing
  line that says the call to action. One file a line, so moving a card never needs a new take. A name
  has to fit inside its card: when a take runs long, shorten the words, not the card.
- **Names said right:** styles.md has how each name is said. Write a name the voice gets wrong as it
  sounds, and have the user listen to the take before it is built in: Claude can't hear it.
- **Loudness:** the finished reel measures −14 LUFS, the level YouTube plays at (`mm preflight` says
  when a master is quiet).
- **Music:** none unless the user asks. Then a quiet bed from the media library, under the voice.

## Building it

The reel is its own project, `<slug>-reel`, so the shot stays a clean project that only renders clips.

1. The final clips go into the reel's `input/clips/` as copies, named by look id.
2. Its sound track is a silent track of the reel's length; the voice lines play from the scene at
   their cards' starts.
3. The reel reads the style names and their order from one list in its own code, the same order as
   the cards. The list, the cards and the voice lines all come from that one list, so they can't
   drift apart.
4. The end card's tiles are the same clips, small and muted, drifting in rows. They loop, so cut each
   tile's loop at a point where the picture is calm.
