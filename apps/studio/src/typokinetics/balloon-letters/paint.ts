// balloon-letters's surfaces as CSS: each letter is drawn three times in the same place, a dark rim with a soft contact
// shadow behind, the body filled with a gradient (light at the top left, deep at the bottom right), and a white gloss
// on top, both clipped to the letter's shape. No filters: gradients only. Pure, with no JSX.
import { hex, mix, parseColour } from './plan.ts';
import type { Material } from './options.ts';

export type Paint = { body: string; rim: string; gloss: string };

const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [0, 0, 0];

/** The gloss laid over every surface: a soft spot near the top left, a thin diagonal streak, a faint light low right. */
const GLOSS =
  'radial-gradient(26% 15% at 33% 27%, rgba(255,255,255,0.95), rgba(255,255,255,0.55) 45%, rgba(255,255,255,0) 100%), ' +
  'linear-gradient(160deg, rgba(255,255,255,0) 34%, rgba(255,255,255,0.32) 39%, rgba(255,255,255,0) 47%), ' +
  'radial-gradient(18% 10% at 68% 76%, rgba(255,255,255,0.28), rgba(255,255,255,0) 100%)';
/** Chrome's gloss is sharper: a small hard star of light. */
const CHROME_GLOSS =
  'radial-gradient(10% 7% at 30% 26%, rgba(255,255,255,1), rgba(255,255,255,0.7) 40%, rgba(255,255,255,0) 100%), ' +
  'linear-gradient(160deg, rgba(255,255,255,0) 36%, rgba(255,255,255,0.5) 40%, rgba(255,255,255,0) 44%)';

/** The middle tone of each surface, for contrast figures: the gloss colour itself, chrome's light steel, pearl's lilac (gold on a key word). */
export const midOf = (material: Material, colour: string, key = false): string => (material === 'gloss' ? colour : material === 'chrome' ? '#c9d1db' : key ? '#ffd36e' : '#c8b4ff');

/** The paint of a letter of `colour` (a balloon colour, or the key colour on a key word) in `material`. */
export const paintOf = (material: Material, colour: string, key: boolean): Paint => {
  const c = parseColour(colour) ?? [255, 79, 163];
  if (material === 'chrome') {
    // a bright sky above a thin steel horizon and a bright floor (light enough to hold on a dark picture), the metal
    // tinted a little by the colour (more on a key word); the rim a near-black steel for a light picture
    const k = key ? 0.45 : 0.12;
    const s = (v: string) => hex(mix(parseColour(v)!, c, k));
    return {
      body: `linear-gradient(180deg, ${s('#ffffff')} 0%, ${s('#dfe6ee')} 28%, ${s('#5f6a78')} 46%, ${s('#9aa5b4')} 53%, ${s('#f4f7fa')} 72%, ${s('#b9c2ce')} 100%)`,
      rim: hex(mix([16, 19, 25], c, 0.1)),
      gloss: CHROME_GLOSS,
    };
  }
  if (material === 'pearl') {
    const stops = key ? ['#fff3c8', '#ffd36e', '#ffb79f', '#fff3c8'] : ['#ffd3ef', '#c8b4ff', '#9ce8ff', '#ecdcff'];
    return {
      body: `linear-gradient(140deg, ${stops[0]} 0%, ${stops[1]} 35%, ${stops[2]} 66%, ${stops[3]} 100%)`,
      rim: key ? '#3d2602' : '#36266f',
      gloss: GLOSS,
    };
  }
  const light = hex(mix(c, WHITE, 0.55));
  const deep = hex(mix(c, BLACK, 0.4));
  return {
    // the swell: light top left, deep bottom right, and a little shade along the bottom of every stroke
    body: `linear-gradient(180deg, rgba(0,0,0,0) 52%, rgba(0,0,0,0.26) 90%), radial-gradient(125% 115% at 30% 22%, ${light} 0%, ${hex(c)} 42%, ${deep} 100%)`,
    rim: rimOf(colour),
    gloss: GLOSS,
  };
};

/** The rim of a gloss letter: its colour taken most of the way to black. */
export const rimOf = (colour: string): string => hex(mix(parseColour(colour) ?? [255, 79, 163], BLACK, 0.76));
