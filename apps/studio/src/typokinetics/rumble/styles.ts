// rumble's lettering hands and the shape of a screen: data only, so the build and the tests read them without a page.

/** A box in fractions of the region: centre x, centre y, width, height of the ink. */
export type Box = [cx: number, cy: number, w: number, h: number];
/** One value for the whole screen, or one per frame of the screen (the last one holds). */
export type PerFrame<T> = T | T[];

export type Paint = 'fill' | 'outline' | 'bubble' | 'bubbleSolid' | 'block3d' | 'hatch' | 'lines' | 'soft' | 'giant' | 'scribble';
/** A font of glyphs.json, by its file name. */
export type FontKey = string;

export type Style = {
  /** What the style is, in words (for the builder choosing one). */
  about: string;
  font: FontKey;
  paint: Paint;
  /** px at a 1080-wide frame. fill: extra stroke that fattens the letters; outline: the line's width. */
  weight?: number;
  /** How far the edges wobble, px at 1080. */
  rough?: number;
  /** 0..1 dry-brush streaks eaten out of the fill. */
  dry?: number;
  /** outline / scribble: how many times the outline is drawn over itself. */
  passes?: number;
  /** bubble: how far the letter is inflated, px at 1080. */
  inflate?: number;
  /** block3d: extrusion steps. */
  depth?: number;
  /** The hand: per-letter rotation (deg), baseline jump and size change (fractions). */
  hand?: { rot: number; dy: number; scale: number };
  /** Gap between stacked lines in font units (1000 = the em); negative overlaps. */
  gap?: number;
  /** Letter spacing factor. */
  track?: number;
  /** Stacked lines are scaled to one width. */
  justify?: boolean;
  /** How much of the hand is re-rolled on every redraw (0 = letters stay put, 1 = a new drawing each time). */
  boil?: number;
};

export type Doodle = 'ring' | 'blob' | 'holes' | 'crack' | 'scribble' | 'field' | 'specks';

export type Screen = {
  /** The line's id and the word's index ("line-4:2"), or a name ("title-ring"). */
  id?: string;
  /** Seconds. A screen owns the region from `from` up to `to`; where no screen is active nothing is drawn. */
  from: number;
  to: number;
  /** The word. "/" stacks lines ("RU/MB/LE"), "^" is an up arrow, "↓" a down arrow. Case is kept as given. */
  text?: string;
  /** The words the screen shows, as shown (its text without the stacking). */
  words?: string[];
  /** The id of the line its words are from. */
  line?: string;
  /** It shows a hero word (or is the first letter of a spelled one). */
  hero?: boolean;
  /** A named style from STYLES. */
  style?: StyleName;
  /** Or a drawn device instead of a word. */
  doodle?: Doodle;
  /** Where the ink sits. One box, or one per frame (that is how a word pops, zooms, shrinks away or climbs). */
  box?: PerFrame<Box>;
  /** Degrees, clockwise. */
  rot?: number;
  /** 0..1 scribble hatching behind the word: 0.1 = a few stray strokes, 0.5 = a ragged block, 1 = the whole
   *  region hatched with the letters left as holes. */
  halo?: PerFrame<number>;
  /** One character per frame: "o" draws only a thin outline (the word being pencilled in), anything else the
   *  style in full. */
  stage?: string;
  extras?: ('rays' | 'sparkle')[];
  /** Frame of the screen from which the rays show. */
  raysFrom?: number;
  /** 0..1 ink opacity (grey chalk). */
  grey?: number;
  /** Overrides of the style. */
  font?: FontKey;
  weight?: number;
  weightBy?: number[];
  dry?: number;
  passes?: number;
  inflate?: number;
  depth?: number;
  shade?: number;
  tumble?: number;
  stagger?: number;
  fillHatch?: number;
  knock?: number;
  grow?: PerFrame<number>;
  /** Doodles: how far it has grown (crack, field, specks), centre (crack), size factor (crack). */
  amount?: PerFrame<number>;
  at?: [number, number];
  scale?: number;
  rays?: number;
  mode?: 'ball' | 'field';
  /** holes: where they are (fractions of the region), how many show on each frame, how far each has cracked. */
  pts?: [number, number][];
  n?: PerFrame<number>;
  cracks?: PerFrame<number>;
  seed?: number;
  /** Drawn in the accent colour (the video's `colours.accent`) while the region is inverted. */
  accent?: boolean;
};

export const HAND = { rot: 4, dy: 0.03, scale: 0.06 };

/** The lettering hands. Each names the hand it stands for, the free font that draws it and how it is drawn. */
export const STYLES = {
  brushCaps: { about: 'tall hand-brushed caps with a slight dry edge', font: 'CoveredByYourGrace.ttf', paint: 'fill', weight: 15, rough: 5, hand: { rot: 5, dy: 0.05, scale: 0.1 }, boil: 0.35 },
  tallBrush: { about: 'tall condensed brush caps', font: 'JustAnotherHand-Regular.ttf', paint: 'fill', weight: 7, rough: 5, dry: 0.15, hand: { rot: 3, dy: 0.03, scale: 0.08 }, boil: 0.35 },
  dryBrush: { about: 'fat marker caps dragged dry', font: 'PermanentMarker-Regular.ttf', paint: 'fill', weight: 4, rough: 6, dry: 0.4, hand: { rot: 6, dy: 0.05, scale: 0.1 }, gap: -40, justify: true, boil: 0.4 },
  scratch: { about: 'scratchy marker scrawl', font: 'RockSalt-Regular.ttf', paint: 'fill', weight: 6, rough: 5, dry: 0.3, hand: { rot: 5, dy: 0.04, scale: 0.1 }, gap: -120, boil: 0.4 },
  fatScript: { about: 'fat brush script', font: 'Knewave-Regular.ttf', paint: 'fill', weight: 3, rough: 5, hand: { rot: 3, dy: 0.02, scale: 0.05 }, gap: -60, boil: 0.3 },
  smoothScript: { about: 'smooth fat script with round terminals', font: 'Pacifico-Regular.ttf', paint: 'fill', weight: 6, rough: 4, hand: { rot: 0, dy: 0, scale: 0 }, gap: -200, boil: 0.3 },
  brushScript: { about: 'pointed brush script, a little dry', font: 'KaushanScript-Regular.ttf', paint: 'fill', weight: 2, rough: 5, dry: 0.2, hand: { rot: 2, dy: 0.02, scale: 0.05 }, gap: -160, boil: 0.3 },
  roundBrush: { about: 'fat soft round-brush letters', font: 'GochiHand-Regular.ttf', paint: 'fill', weight: 22, rough: 6, hand: { rot: 7, dy: 0.06, scale: 0.14 }, gap: 10, justify: true, boil: 0.35 },
  thinScript: { about: 'thin pencil handwriting', font: 'ReenieBeanie.ttf', paint: 'fill', weight: 2, rough: 3, hand: { rot: 2, dy: 0.02, scale: 0.05 }, boil: 0.4 },
  hairScript: { about: 'hairline monoline script', font: 'Sacramento-Regular.ttf', paint: 'fill', weight: 0.5, rough: 3, hand: { rot: 0, dy: 0, scale: 0 }, boil: 0.3 },
  flourish: { about: 'thin flourished copperplate script', font: 'MrsSaintDelafield-Regular.ttf', paint: 'fill', weight: 1.5, rough: 3, hand: { rot: 0, dy: 0, scale: 0 }, boil: 0.3 },
  tallScript: { about: 'tall thin upright script', font: 'Qwigley-Regular.ttf', paint: 'fill', weight: 3, rough: 4, dry: 0.1, hand: { rot: 2, dy: 0.02, scale: 0.05 }, boil: 0.35 },
  thinCaps: { about: 'thin tall caps', font: 'AmaticSC-Bold.ttf', paint: 'fill', weight: 1, rough: 3, hand: { rot: 4, dy: 0.04, scale: 0.12 }, boil: 0.35 },
  sketch: { about: 'pencil-outlined block letters, the outline drawn several times', font: 'LondrinaSolid-Black.ttf', paint: 'outline', weight: 3.5, passes: 3, rough: 6, hand: { rot: 6, dy: 0.04, scale: 0.1 }, gap: 30, justify: true, boil: 0.5 },
  blockOutline: { about: 'block letters as one fat outline', font: 'LondrinaSolid-Black.ttf', paint: 'outline', weight: 22, passes: 1, rough: 7, hand: { rot: 9, dy: 0.06, scale: 0.12 }, gap: 60, justify: true, boil: 0.6 },
  comic3d: { about: 'comic caps with an extruded outline', font: 'LuckiestGuy-Regular.ttf', paint: 'block3d', depth: 5, rough: 5, hand: { rot: 5, dy: 0.04, scale: 0.08 }, boil: 0.4 },
  block3d: { about: 'outlined block letters with drawn 3D sides', font: 'LondrinaSolid-Black.ttf', paint: 'block3d', depth: 8, rough: 4, hand: { rot: 6, dy: 0.05, scale: 0.1 }, gap: 40, justify: true, boil: 0.4 },
  blockHatch: { about: 'fat block letters filled with chalk hatching', font: 'LondrinaSolid-Black.ttf', paint: 'hatch', weight: 5, rough: 6, hand: { rot: 5, dy: 0.04, scale: 0.1 }, gap: 30, justify: true, boil: 0.4 },
  bubble: { about: 'bubble letters: inflated outlines that overlap', font: 'BagelFatOne-Regular.ttf', paint: 'bubble', inflate: 8, weight: 8, rough: 5, hand: { rot: 8, dy: 0.05, scale: 0.1 }, gap: -90, track: 0.9, justify: true, boil: 0.4 },
  bubbleSolid: { about: 'bubble letters cut out of a fat halo', font: 'BagelFatOne-Regular.ttf', paint: 'bubbleSolid', inflate: 8, weight: 34, rough: 6, hand: { rot: 6, dy: 0.04, scale: 0.08 }, gap: -110, track: 0.88, justify: true, boil: 0.4 },
  lined: { about: 'letters drawn as bundles of parallel lines', font: 'CoveredByYourGrace.ttf', paint: 'lines', weight: 3, rough: 3, hand: { rot: 3, dy: 0.02, scale: 0.05 }, gap: 120, boil: 0.3 },
  soft: { about: 'wet smeared brush, edges blurred', font: 'Knewave-Regular.ttf', paint: 'soft', weight: 4, rough: 4, hand: { rot: 2, dy: 0.02, scale: 0.04 }, boil: 0.3 },
  giant: { about: 'one letter filling the region, painted in several passes on a hatched field', font: 'PermanentMarker-Regular.ttf', paint: 'giant', weight: 26, rough: 9, hand: { rot: 3, dy: 0, scale: 0 }, boil: 1 },
  scribbleType: { about: 'letters scribbled as loose loops of line', font: 'LondrinaSolid-Regular.ttf', paint: 'scribble', weight: 4, passes: 4, rough: 14, hand: { rot: 9, dy: 0.06, scale: 0.14 }, gap: 40, justify: true, boil: 0.8 },
  graffiti: { about: 'gym-wall graffiti marker, dragged a little dry', font: 'SedgwickAveDisplay-Regular.ttf', paint: 'fill', weight: 7, rough: 5, dry: 0.25, hand: { rot: 6, dy: 0.05, scale: 0.1 }, gap: -60, justify: true, boil: 0.4 },
  comicCaps: { about: 'action-comic caps, leaning hard', font: 'Bangers-Regular.ttf', paint: 'fill', weight: 6, rough: 5, hand: { rot: 6, dy: 0.05, scale: 0.1 }, gap: -40, justify: true, boil: 0.35 },
  heavyHatch: { about: 'heavy rounded slab letters filled with chalk hatching', font: 'TitanOne-Regular.ttf', paint: 'hatch', weight: 5, rough: 6, hand: { rot: 5, dy: 0.04, scale: 0.1 }, gap: 30, justify: true, boil: 0.4 },
  heavyBlock: { about: 'heavy rounded slab letters with drawn 3D sides', font: 'TitanOne-Regular.ttf', paint: 'block3d', depth: 7, rough: 4, hand: { rot: 6, dy: 0.05, scale: 0.1 }, gap: 40, justify: true, boil: 0.4 },
  dokdoBrush: { about: 'fast dry brush strokes, rough and condensed', font: 'Dokdo-Regular.ttf', paint: 'fill', weight: 6, rough: 5, dry: 0.35, hand: { rot: 5, dy: 0.05, scale: 0.1 }, gap: -40, justify: true, boil: 0.4 },
  chalkBrush: { about: 'chunky brush handwriting with a chalky edge', font: 'CaveatBrush-Regular.ttf', paint: 'fill', weight: 6, rough: 4, dry: 0.3, hand: { rot: 4, dy: 0.04, scale: 0.08 }, gap: -60, boil: 0.35 },
  inkBrush: { about: 'quick ink-brush script, thick and thin', font: 'NanumBrushScript-Regular.ttf', paint: 'fill', weight: 5, rough: 4, dry: 0.15, hand: { rot: 3, dy: 0.03, scale: 0.06 }, gap: -80, boil: 0.35 },
} satisfies Record<string, Style>;
export type StyleName = keyof typeof STYLES;

/** The up and down arrows ('^', '↓'), drawn in a 1000-unit em; every other icon comes from the icon font. */
export const ARROWS: Record<string, { d: string; w: number }> = {
  '^': { d: 'M300 -720L560 -420L400 -420L400 0L200 0L200 -420L40 -420Z', w: 600 },
  '\u2193': { d: 'M300 0L560 -300L400 -300L400 -720L200 -720L200 -300L40 -300Z', w: 600 },
};

/** Words that get an icon (a row of its own under the word, or beside the words), by the word in lower case. */
export const ICONS: Record<string, string> = {
  gym: '\u{1F3CB}', rep: '\u{1F3CB}', 'forty-five': '\u{1F3CB}', metal: '\u{1F3CB}', plates: '\u{1F3CB}',
  muscles: '\u{1F4AA}', pump: '\u{1F4AA}', stronger: '\u{1F4AA}', gains: '\u{1F4AA}', "body's": '\u{1F4AA}',
  mirror: '\u{1FA9E}', sweating: '\u{1F4A6}', ruthless: '\u{1F480}', toothless: '\u{1F480}', fear: '\u{1F480}',
  vision: '\u{1F441}', mission: '\u{1F3AF}', core: '\u{1F3AF}', minute: '\u{23F1}', year: '\u{23F1}', delays: '\u{23F1}',
  gear: '\u{2699}', grind: '\u{2699}', grinding: '\u{2699}', bass: '\u{1F50A}', peak: '\u{26F0}',
  erratic: '\u{26A1}', adrenaline: '\u{26A1}', spark: '\u{26A1}', drastic: '\u{26A1}',
  iron: '\u{270A}', palms: '\u{270A}', grip: '\u{270A}', tight: '\u{270A}', fight: '\u{1F94A}', battle: '\u{2694}',
  lion: '\u{1F981}', pain: '\u{1F4A2}', damage: '\u{1F4A2}', provoke: '\u{1F4A2}', train: '\u{1F682}',
  fire: '\u{1F525}', smoke: '\u{1F4A8}', beast: '\u{1F402}', monster: '\u{1F98D}', dark: '\u{1F319}', night: '\u{1F319}',
  boulders: '\u{1FAA8}', wall: '\u{1F9F1}', call: '\u{1F4E3}', loud: '\u{1F4E3}', veins: '\u{1FA78}', blood: '\u{1FA78}',
  map: '\u{1F5FA}', win: '\u{1F3C6}', winning: '\u{1F3C6}', floor: '\u2193', low: '\u2193', heart: '\u{1F493}',
  numbers: '\u{1F4C8}', work: '\u{1F4C8}', crushing: '\u{1F4A5}', limit: '\u{1F4A5}', limits: '\u{1F4A5}', weakness: '\u{1F4A5}',
  drop: '\u{1F4A3}', steel: '\u{26D3}', haters: '\u{1F440}', earthquake: '\u{1F30B}', sky: '\u{1F680}', high: '\u{1F680}',
  elevating: '\u{1F680}', more: '\u{1F4AF}', bonkers: '\u{1F92F}', bullets: '\u{1F4A5}', stunned: '\u{1F92F}', up: '^',
};
/** The characters the icon font must hold: every icon but the drawn arrows (`mm typo glyphs` outlines these). */
export const ICON_CHARS: string[] = [...new Set(Object.values(ICONS))].filter(c => !ARROWS[c]).sort();
