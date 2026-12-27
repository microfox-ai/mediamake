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

  pair('anton-inter', 'Anton over Inter', { family: 'Anton', weight: 400, caps: true }, { family: 'Inter', weight: 500 }, 'A heavy poster hero over a neutral, almost invisible text face. The plain default for a hero-word video.', ['bold', 'neutral', 'poster', 'sans', 'default']),
  pair('playfair-montserrat', 'Serif hero, spaced capitals', { family: 'Playfair Display', weight: 800, italic: true }, { family: 'Montserrat', weight: 500, caps: true }, 'An italic serif hero over small, widely spaced capitals. Classy; the look of a perfume ad or an album sleeve.', ['serif', 'italic', 'spaced capitals', 'elegant', 'luxury']),
  pair('marker-oswald', 'Marker hero, Oswald', { family: 'Permanent Marker', weight: 400 }, { family: 'Oswald', weight: 500, caps: true }, 'A hand-drawn marker hero over tight capitals: raw against tidy. For rap, rock and anything with attitude.', ['marker', 'handwriting', 'condensed', 'raw', 'street']),
  pair('abril-poppins', 'Abril over Poppins', { family: 'Abril Fatface', weight: 400 }, { family: 'Poppins', weight: 400 }, 'A fat, curvy display serif for the hero and a soft round sans for the rest. Warm and a little retro.', ['display', 'serif', 'round', 'retro', 'warm']),
  pair('bangers-barlow', 'Bangers over Barlow Condensed', { family: 'Bangers', weight: 400 }, { family: 'Barlow Condensed', weight: 600, caps: true }, 'A comic-book hero over narrow capitals. Loud and playful: anime edits, memes, hype.', ['comic', 'anime', 'loud', 'playful', 'condensed']),
  pair('cinzel-cormorant', 'Cinzel over Cormorant', { family: 'Cinzel', weight: 800 }, { family: 'Cormorant Garamond', weight: 500, italic: true }, 'Carved Roman capitals for the hero, a fine serif italic for the rest. Epic, ancient, devotional.', ['epic', 'roman', 'serif', 'devotional', 'cinematic']),
  pair('rubik-mono-rubik', 'Rubik Mono over Rubik', { family: 'Rubik Mono One', weight: 400 }, { family: 'Rubik', weight: 500 }, 'A chunky, square hero from the same family as its text face, so the two always agree. Friendly and bold.', ['chunky', 'rounded', 'same family', 'friendly', 'bold']),
  pair('racing-metal', 'Racing Metal', { family: 'Metal Mania', weight: 400, caps: true }, { family: 'Racing Sans One', weight: 400, caps: true }, 'A spiked heavy-metal display face for the words that land, over a fast, leaning sans for the lead-in. Made for rap and battle anime: loud, sharp, a little dangerous. Set the hero about two and a half times the size of the rest and track it a little wide.', ['metal', 'rap', 'anime', 'aggressive', 'italic', 'display', 'battle', 'heavy']),
  pair('script-josefin', 'Script hero, thin capitals', { family: 'Great Vibes', weight: 400 }, { family: 'Josefin Sans', weight: 300, caps: true }, 'A flowing script hero over thin, airy capitals. Soft, bridal, dreamy.', ['script', 'thin', 'soft', 'dreamy', 'romantic']),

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
