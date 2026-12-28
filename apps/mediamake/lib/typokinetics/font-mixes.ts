/**
 * The font mixes: a choice of faces for a video's lyrics. One face for everything, a hero face with a
 * normal face, or a group of faces that take turns from shot to shot. Every face is a Google font (open
 * licence), named by its family. A person can also build a mix of their own from any Google font.
 */

export type Face = { family: string; weight: number; italic?: boolean; caps?: boolean };

export type FontMixKind = 'single' | 'pair' | 'group';

export type FontMix = {
  id: string;
  name: string;
  kind: FontMixKind;
  /** single: the one face. pair: the hero face, then the normal face. group: the faces that take turns (2 to 6). */
  faces: Face[];
  /** What it feels like, in a line. */
  about: string;
  tags: string[];
  /** Built on the page by the person, not from the shelf. */
  custom?: true;
  /** Saved for everyone by a member: their display name. */
  by?: string;
};

export const KIND_LABEL: Record<FontMixKind, string> = {
  single: 'One font',
  pair: 'Hero + normal',
  group: 'A font a shot',
};

/** How many faces a kind takes. */
export const FACES: Record<FontMixKind, { least: number; most: number }> = {
  single: { least: 1, most: 1 },
  pair: { least: 2, most: 2 },
  group: { least: 2, most: 6 },
};

/** A face in words: "Playfair Display 800 italic, in capitals". */
export const faceLabel = (face: Face): string => `${face.family} ${face.weight}${face.italic ? ' italic' : ''}${face.caps ? ', in capitals' : ''}`;

/** The mix as an instruction for the AI that builds the video. */
export const fontMixPrompt = (mix: FontMix): string => {
  const [first, second] = mix.faces;
  const lines =
    mix.kind === 'single'
      ? [
          `Fonts: one face for every word: ${faceLabel(first)}.`,
          'Rules: no second face anywhere. Contrast comes from size, and from colour or the word effect, never from another font.',
        ]
      : mix.kind === 'pair'
        ? [
            `Fonts: two faces. Hero words: ${faceLabel(first)}. Every other word: ${faceLabel(second)}.`,
            'Rules: a hero word is the marked word of a line, or the word that carries its meaning when none is marked (at most one or two a line). The hero face is never used for running words and the normal face never for a hero. Where the layout allows, the hero is clearly bigger (about three times the normal size).',
          ]
        : [
            `Fonts: a different face for each shot, taken in turn from this group: ${mix.faces.map(faceLabel).join('; ')}.`,
            'Rules: one face a shot (never two faces inside one shot), and never the same face twice in a row. Go through the group in a mixed but repeatable order, so the same line gets the same face on every render. Adjust each face\'s size so the shots look equally heavy.',
          ];
  return [...lines, `Feel: ${mix.about}`, 'All of them are Google Fonts (open licence), loaded by family name.'].join('\n');
};

const single = (id: string, name: string, face: Face, about: string, tags: string[]): FontMix => ({ id, name, kind: 'single', faces: [face], about, tags });
const pair = (id: string, name: string, hero: Face, normal: Face, about: string, tags: string[]): FontMix => ({ id, name, kind: 'pair', faces: [hero, normal], about, tags });
const group = (id: string, name: string, faces: Face[], about: string, tags: string[]): FontMix => ({ id, name, kind: 'group', faces, about, tags });

export const FONT_MIXES: FontMix[] = [
  single('anton', 'Anton', { family: 'Anton', weight: 400, caps: true }, 'Tall, heavy and tight: a poster shout. The safest face for big words over a busy picture.', ['bold', 'condensed', 'sans', 'poster', 'impact']),
  single('bebas-neue', 'Bebas Neue', { family: 'Bebas Neue', weight: 400, caps: true }, 'Clean narrow capitals, lighter than Anton. Reads as a film title or a sports graphic.', ['condensed', 'sans', 'capitals', 'title', 'clean']),
  single('montserrat-heavy', 'Montserrat, heavy', { family: 'Montserrat', weight: 800 }, 'Round, wide and friendly. A modern pop look that stays readable small.', ['geometric', 'sans', 'pop', 'modern', 'wide']),
  single('playfair-italic', 'Playfair Display, italic', { family: 'Playfair Display', weight: 700, italic: true }, 'A high-contrast serif italic: elegant, a little dramatic. For slow and romantic songs.', ['serif', 'italic', 'elegant', 'romantic', 'editorial']),
  single('caveat', 'Caveat', { family: 'Caveat', weight: 700 }, 'Quick handwriting, as if written in a notebook. Personal and soft.', ['handwriting', 'script', 'personal', 'soft', 'diary']),
  single('space-mono', 'Space Mono', { family: 'Space Mono', weight: 700 }, 'A typewriter-like mono face. Reads as code, a terminal or a confession typed out.', ['monospace', 'typewriter', 'tech', 'terminal']),
  single('mukta', 'Mukta', { family: 'Mukta', weight: 700 }, 'A calm sans that writes both Latin and Devanagari in one voice. For chants and devotional songs.', ['devanagari', 'hindi', 'chant', 'devotional', 'sans']),
  single('cormorant', 'Cormorant Garamond', { family: 'Cormorant Garamond', weight: 600 }, 'A fine old-style serif. Quiet, literary, expensive-looking; needs a calm picture and some size.', ['serif', 'classic', 'literary', 'quiet', 'cinematic']),
  // from the old timelines' caption tracks: a face that carried the whole line
  single('racing-sans', 'Speed italic', { family: 'Racing Sans One', weight: 400, caps: true }, 'One fast, leaning display face for every word: the line looks like it is already moving. Anime openings, sport, hype.', ['italic', 'fast', 'anime', 'sport', 'display', 'timeline']),
  single('fugaz-one', 'Heavy lean', { family: 'Fugaz One', weight: 400, caps: true }, 'A heavy italic with round shoulders, in capitals. Loud and friendly at once: chants, team songs, hype verses.', ['italic', 'heavy', 'sport', 'hype', 'display', 'timeline']),
  single('trade-winds', 'Pirate poster', { family: 'Trade Winds', weight: 400, caps: true }, 'A rough, theatrical display face, like a hand-painted tavern sign. Adventure songs and sea stories.', ['adventure', 'pirate', 'theatrical', 'rough', 'display', 'timeline']),
  single('bangers', 'Comic shout', { family: 'Bangers', weight: 400, caps: true }, 'Comic-book capitals on their own, with no quiet face beside them. Fun, loud, a little silly.', ['comic', 'fun', 'anime', 'loud', 'capitals', 'timeline']),
  single('rozha-one', 'Love letter serif', { family: 'Rozha One', weight: 400 }, 'A heavy serif with thin hairlines, set in capitalised words. It reads like the heading of a letter: ballads and confessions.', ['serif', 'love', 'ballad', 'elegant', 'high contrast', 'timeline']),
  single('courgette', 'Warm brush script', { family: 'Courgette', weight: 400 }, 'A round brush script in capitalised words. Warm and easy, for pop and love songs that smile.', ['script', 'brush', 'love', 'pop', 'warm', 'timeline']),
  single('ramabhadra', 'Telugu display', { family: 'Ramabhadra', weight: 400 }, 'A bold Telugu display face (it writes Latin too). For devotional songs in Telugu, where one strong face carries every word.', ['telugu', 'devotional', 'bold', 'display', 'timeline']),

  pair('anton-inter', 'Anton over Inter', { family: 'Anton', weight: 400, caps: true }, { family: 'Inter', weight: 500 }, 'A heavy poster hero over a neutral, almost invisible text face. The plain default for a hero-word video.', ['bold', 'neutral', 'poster', 'sans', 'default']),
  pair('playfair-montserrat', 'Serif hero, spaced capitals', { family: 'Playfair Display', weight: 800, italic: true }, { family: 'Montserrat', weight: 500, caps: true }, 'An italic serif hero over small, widely spaced capitals. Classy; the look of a perfume ad or an album sleeve.', ['serif', 'italic', 'spaced capitals', 'elegant', 'luxury']),
  pair('marker-oswald', 'Marker hero, Oswald', { family: 'Permanent Marker', weight: 400 }, { family: 'Oswald', weight: 500, caps: true }, 'A hand-drawn marker hero over tight capitals: raw against tidy. For rap, rock and anything with attitude.', ['marker', 'handwriting', 'condensed', 'raw', 'street']),
  pair('abril-poppins', 'Abril over Poppins', { family: 'Abril Fatface', weight: 400 }, { family: 'Poppins', weight: 400 }, 'A fat, curvy display serif for the hero and a soft round sans for the rest. Warm and a little retro.', ['display', 'serif', 'round', 'retro', 'warm']),
  pair('bangers-barlow', 'Bangers over Barlow Condensed', { family: 'Bangers', weight: 400 }, { family: 'Barlow Condensed', weight: 600, caps: true }, 'A comic-book hero over narrow capitals. Loud and playful: anime edits, memes, hype.', ['comic', 'anime', 'loud', 'playful', 'condensed']),
  pair('cinzel-cormorant', 'Cinzel over Cormorant', { family: 'Cinzel', weight: 800 }, { family: 'Cormorant Garamond', weight: 500, italic: true }, 'Carved Roman capitals for the hero, a fine serif italic for the rest. Epic, ancient, devotional.', ['epic', 'roman', 'serif', 'devotional', 'cinematic']),
  pair('rubik-mono-rubik', 'Rubik Mono over Rubik', { family: 'Rubik Mono One', weight: 400 }, { family: 'Rubik', weight: 500 }, 'A chunky, square hero from the same family as its text face, so the two always agree. Friendly and bold.', ['chunky', 'rounded', 'same family', 'friendly', 'bold']),
  pair('racing-metal', 'Racing Metal', { family: 'Metal Mania', weight: 400, caps: true }, { family: 'Racing Sans One', weight: 400, caps: true }, 'A spiked heavy-metal display face for the words that land, over a fast, leaning sans for the lead-in. Made for rap and battle anime: loud, sharp, a little dangerous. Set the hero about two and a half times the size of the rest and track it a little wide.', ['metal', 'rap', 'anime', 'aggressive', 'italic', 'display', 'battle', 'heavy']),
  pair('script-josefin', 'Script hero, thin capitals', { family: 'Great Vibes', weight: 400 }, { family: 'Josefin Sans', weight: 300, caps: true }, 'A flowing script hero over thin, airy capitals. Soft, bridal, dreamy.', ['script', 'thin', 'soft', 'dreamy', 'romantic']),
  // from the old timelines' caption tracks: the highlight face, then the face of the rest of the line
  pair('bebas-roboto-italic', 'Caption classic', { family: 'Bebas Neue', weight: 400, caps: true }, { family: 'Roboto', weight: 600, italic: true, caps: true }, 'Tall condensed capitals for the hero word over a bold italic for the rest. Clean and neutral: it suits any song and never fights the picture.', ['clean', 'condensed', 'italic', 'default', 'any song', 'timeline']),
  pair('racing-schoolbell', 'Speed and scribble', { family: 'Racing Sans One', weight: 400, caps: true }, { family: 'Schoolbell', weight: 400, caps: true }, 'A fast leaning hero word over a light handwritten line. Playful and quick: the look of a fan-made anime lyric video.', ['anime', 'hype', 'playful', 'handwriting', 'italic', 'timeline']),
  pair('racing-fugaz', 'All leaning forward', { family: 'Racing Sans One', weight: 400, caps: true }, { family: 'Fugaz One', weight: 400, caps: true }, 'Two heavy italic display faces, so every word leans the same way. Rap, sport and anything that runs.', ['anime', 'sport', 'fast', 'rap', 'italic', 'timeline']),
  pair('cinzel-deco-racing', 'Myth meets speed', { family: 'Cinzel Decorative', weight: 400, caps: true }, { family: 'Racing Sans One', weight: 400, caps: true }, 'An ornate classical capital for the hero word over a fast italic line: an old legend told at speed. Epic and fantasy songs.', ['epic', 'fantasy', 'anime', 'classical', 'italic', 'timeline']),
  pair('tradewinds-racing', 'Pirate hero, fast line', { family: 'Trade Winds', weight: 400, caps: true }, { family: 'Racing Sans One', weight: 400, caps: true }, 'A rough tavern-sign hero word over a fast italic line. Adventure with some pace to it.', ['adventure', 'pirate', 'anime', 'rough', 'italic', 'timeline']),
  pair('saira-ysabeau', 'Stencil speech', { family: 'Saira Stencil', weight: 700, caps: true }, { family: 'Ysabeau', weight: 500, caps: true }, 'A military stencil for the hero word over a soft, calm sans. A speech before a battle: motivation and war songs.', ['stencil', 'war', 'motivation', 'speech', 'military', 'timeline']),
  pair('uncial-pirata', 'Old legends', { family: 'Uncial Antiqua', weight: 400, caps: true }, { family: 'Pirata One', weight: 400 }, 'Round medieval capitals for the hero word over a blackletter line. Swords, old gods and sagas.', ['fantasy', 'medieval', 'epic', 'blackletter', 'legend', 'timeline']),
  pair('zendots-fugaz', 'Techno lean', { family: 'Zen Dots', weight: 400, caps: true }, { family: 'Fugaz One', weight: 400, caps: true }, 'A wide, rounded techno face for the hero word over a heavy italic. Sci-fi, games and electronic music.', ['tech', 'sci-fi', 'edm', 'wide', 'italic', 'timeline']),
  pair('michroma-fugaz', 'Wide tech, heavy italic', { family: 'Michroma', weight: 400, caps: true }, { family: 'Fugaz One', weight: 400, caps: true }, 'Wide extended capitals for the hero word, a heavy italic for the rest. A racing-team graphic: fast and engineered.', ['tech', 'racing', 'hype', 'wide', 'italic', 'timeline']),
  pair('rocksalt-novasquare', 'Scrawl over circuit', { family: 'Rock Salt', weight: 400, caps: true }, { family: 'Nova Square', weight: 400, caps: true }, 'A scrawled marker hero word over a square techno line: a hand against a machine. Edgy and dark.', ['grunge', 'anime', 'edgy', 'marker', 'tech', 'timeline']),
  pair('protest-oswald', 'Protest poster', { family: 'Protest Revolution', weight: 400, caps: true }, { family: 'Oswald', weight: 500, caps: true }, 'A brushed placard hero word over narrow, tidy capitals. Raw and angry: rap and rebel songs.', ['rebel', 'rap', 'raw', 'brush', 'condensed', 'timeline']),
  pair('stalinist-fugaz', 'Slab stadium', { family: 'Stalinist One', weight: 400, caps: true }, { family: 'Fugaz One', weight: 400, caps: true }, 'A massive slab hero word, best tracked wide, over a heavy italic. A stadium scoreboard: sport and rivalry.', ['sport', 'hype', 'anime', 'slab', 'wide', 'timeline']),
  pair('metalmania-bebas', 'Villain metal', { family: 'Metal Mania', weight: 400, caps: true }, { family: 'Bebas Neue', weight: 400, caps: true }, 'A spiked heavy-metal hero word over tall condensed capitals. Dark and theatrical, for villains and monsters; the hero word looks best spaced wide with a glow.', ['metal', 'dark', 'villain', 'anime', 'condensed', 'timeline']),
  pair('michroma-aldrich', 'Cold tech', { family: 'Michroma', weight: 400, caps: true }, { family: 'Aldrich', weight: 400, caps: true }, 'Wide extended capitals over a squared sans, both a little spaced. Cold, precise and distant.', ['tech', 'cold', 'anime', 'wide', 'squared', 'timeline']),
  pair('handwritten-quicksand', 'Tender handwriting', { family: 'Nothing You Could Do', weight: 400 }, { family: 'Quicksand', weight: 500 }, 'A thin handwritten hero word over a soft rounded sans. Gentle and close, like a note left for someone.', ['handwriting', 'cute', 'tender', 'soft', 'rounded', 'timeline']),
  pair('poiret-quicksand', 'Airy deco', { family: 'Poiret One', weight: 400, caps: true }, { family: 'Quicksand', weight: 500, caps: true }, 'Thin art-deco capitals over smaller rounded capitals. Quiet and full of air, for slow love songs.', ['deco', 'thin', 'love', 'ballad', 'minimal', 'timeline']),
  pair('novaflat-novaoval', 'Quirky geometric', { family: 'Nova Flat', weight: 400 }, { family: 'Nova Oval', weight: 400 }, 'Two odd geometric display faces from one family, in capitalised words. Smooth and a little strange: late-night pop and R&B.', ['geometric', 'pop', 'r&b', 'sultry', 'display', 'timeline']),
  pair('condiment-bebas', 'Script over capitals', { family: 'Condiment', weight: 400 }, { family: 'Bebas Neue', weight: 400, caps: true }, 'A lively brush script for the hero word over tall condensed capitals. The script gives the feeling, the capitals keep it readable.', ['script', 'brush', 'condensed', 'pop', 'contrast', 'timeline']),

  group('poster-wall', 'Poster wall', [{ family: 'Anton', weight: 400, caps: true }, { family: 'Bebas Neue', weight: 400, caps: true }, { family: 'Archivo Black', weight: 400, caps: true }, { family: 'Oswald', weight: 700, caps: true }], 'Four heavy sans faces that look related. Every shot changes a little without the video losing its voice.', ['bold', 'sans', 'capitals', 'variety', 'poster']),
  group('hand-drawn', 'Hand-drawn', [{ family: 'Permanent Marker', weight: 400 }, { family: 'Rock Salt', weight: 400 }, { family: 'Caveat Brush', weight: 400 }, { family: 'Gloria Hallelujah', weight: 400 }, { family: 'Bangers', weight: 400 }], 'Five different hands: marker, brush, pen. Each shot looks written by someone new.', ['handwriting', 'marker', 'brush', 'sketchbook', 'variety']),
  group('editorial-serifs', 'Editorial serifs', [{ family: 'Playfair Display', weight: 700 }, { family: 'DM Serif Display', weight: 400 }, { family: 'Cormorant Garamond', weight: 600, italic: true }, { family: 'Libre Baskerville', weight: 400, italic: true }], 'Four serifs, upright and italic. A magazine spread that turns a page on every shot.', ['serif', 'italic', 'editorial', 'magazine', 'elegant']),
  group('ransom-note', 'Ransom note', [{ family: 'Monoton', weight: 400 }, { family: 'Bungee', weight: 400 }, { family: 'Creepster', weight: 400 }, { family: 'Press Start 2P', weight: 400 }, { family: 'Special Elite', weight: 400 }], 'Five faces with nothing in common: neon, signage, horror, pixels, typewriter. Chaos on purpose.', ['chaos', 'mixed', 'zine', 'glitch', 'collage']),
  group('one-family-weights', 'One family, three weights', [{ family: 'Montserrat', weight: 200 }, { family: 'Montserrat', weight: 500 }, { family: 'Montserrat', weight: 900 }], 'The same face thin, medium and black. The gentlest kind of variety: only the weight moves.', ['weights', 'one family', 'subtle', 'modern', 'sans']),
];

/** One mix by its id. */
export const fontMixOf = (id: string): FontMix | undefined => FONT_MIXES.find(mix => mix.id === id);

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A mix a person built: named and described from its faces. The same faces always give the same id. */
export const customMix = (kind: FontMixKind, faces: Face[]): FontMix | null => {
  const { least, most } = FACES[kind];
  const kept = faces.filter(face => face.family.trim()).slice(0, most);
  if (kept.length < least) return null;
  const names = kept.map(face => face.family);
  return {
    id: `custom-${kind}-${kept.map(face => slug(`${face.family}-${face.weight}${face.italic ? '-italic' : ''}${face.caps ? '-caps' : ''}`)).join('-')}`,
    name: kind === 'single' ? names[0] : kind === 'pair' ? `${names[0]} over ${names[1]}` : names.join(', '),
    kind,
    faces: kept,
    about: 'A mix I put together myself on the page.',
    tags: ['my own'],
    custom: true,
  };
};

/** A stored custom mix, checked: null when it isn't one the page can draw. */
export const parseMix = (raw: unknown): FontMix | null => {
  const mix = raw as Partial<FontMix> | null;
  if (!mix || typeof mix !== 'object' || !(mix.kind === 'single' || mix.kind === 'pair' || mix.kind === 'group') || !Array.isArray(mix.faces)) return null;
  const faces: Face[] = [];
  for (const face of mix.faces as Partial<Face>[]) {
    if (!face || typeof face.family !== 'string' || face.family.length > 80 || !/^[\p{L}\p{N} ]+$/u.test(face.family)) return null;
    const weight = Number(face.weight);
    if (!Number.isFinite(weight) || weight < 100 || weight > 900) return null;
    faces.push({ family: face.family, weight, ...(face.italic === true && { italic: true as const }), ...(face.caps === true && { caps: true as const }) });
  }
  return customMix(mix.kind, faces);
};

/* ---------- The specimen: a mix shown on a few words ---------- */

/** One row of a mix's specimen: its text, which of the mix's faces sets it, and its size as a part of the frame's height. */
export type SpecimenRow = { text: string; face: number; size: number };

const chunks = (words: string[], most: number): string[][] => {
  const count = Math.ceil(words.length / most);
  const each = Math.ceil(words.length / count);
  return Array.from({ length: count }, (_, i) => words.slice(i * each, (i + 1) * each));
};

/**
 * A mix on some lines: one font shows a big row and a small one; a pair shows a line with its longest
 * word as the hero; a group shows a short phrase in each face. No lines, no rows.
 */
export const specimen = (mix: FontMix, lines: { text: string }[]): SpecimenRow[] => {
  const texts = lines.map(line => line.text.trim()).filter(Boolean);
  if (!texts.length) return [];
  if (mix.kind === 'single') return [{ text: texts[0], face: 0, size: 0.2 }, ...(texts[1] ? [{ text: texts[1], face: 0, size: 0.085 }] : [])];
  if (mix.kind === 'pair') {
    const words = (texts.find(text => text.split(/\s+/).length >= 3) ?? texts[0]).split(/\s+/);
    const hero = words.reduce((best, word, i) => (word.length >= words[best].length ? i : best), 0);
    const [before, after] = [words.slice(0, hero).join(' '), words.slice(hero + 1).join(' ')];
    return [
      ...(before ? [{ text: before, face: 1, size: 0.075 }] : []),
      { text: words[hero], face: 0, size: 0.3 },
      ...(after ? [{ text: after, face: 1, size: 0.075 }] : []),
    ];
  }
  const phrases = texts.flatMap(text => chunks(text.split(/\s+/), 3).map(words => words.join(' ')));
  const size = Math.min(0.16, 0.84 / (mix.faces.length * 1.25));
  return mix.faces.map((_, face) => ({ text: phrases[face % phrases.length], face, size }));
};
