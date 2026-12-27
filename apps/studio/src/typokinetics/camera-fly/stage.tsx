// camera-fly's three.js half: the camera with the plan's lens, the words as textures on planes, the light that
// crosses a phrase and the dust. It works nothing out: every place, strength and time comes from plan.ts and dust.ts,
// so the same frame is the same picture on every render. The functions here give three.js elements for the scene
// index.tsx draws inside its <ThreeCanvas>; they are called as the frame is drawn, never left to a clock.
import React from 'react';
import { AdditiveBlending, CanvasTexture, Color, DoubleSide, Matrix4, PerspectiveCamera, SRGBColorSpace } from 'three';
import type { Mote } from './dust';
import { fogOf, lightAt, litOf, type DrawnPlane, type StylePlan } from './plan';

/** The scene's camera: at the origin, looking along -z, with the plan's lens (a three.js projection matrix). It never moves: the planes are placed before it. */
export const cameraOf = (lens: number[]): PerspectiveCamera => {
  const camera = new PerspectiveCamera();
  // the lens is the plan's own, so the canvas's size never works one out for it
  (camera as PerspectiveCamera & { manual?: boolean }).manual = true;
  camera.projectionMatrix.fromArray(lens);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return camera;
};

/* ---------- the words, as textures ---------- */

/** A word drawn once: its texture, and the size of the plane it covers, in the plan's px (the word with room round it). */
type Sheet = { texture: CanvasTexture; w: number; h: number };

/** Texture pixels to a px of the word at rest: the camera pushes in and a preview may be on a dense screen. */
const TEXELS = 2;
/** No texture is wider or taller than this. */
const MOST = 4096;
/** The room round a word in its texture, times its size: for its shadow and for letters that reach past their box. */
const ROOM = 0.3;
/** How many words' textures are kept at most, beyond the ones in use. */
const KEPT = 160;

/** The word in white with its soft dark shadow, set as CSS sets a line of its own height: the font's ascent and descent centred in the size. */
const drawWord = (text: string, w: number, size: number, family: string, weight: number): Sheet => {
  const pad = ROOM * size;
  const k = Math.min(TEXELS, MOST / (w + 2 * pad), MOST / (size + 2 * pad));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.ceil((w + 2 * pad) * k));
  canvas.height = Math.max(2, Math.ceil((size + 2 * pad) * k));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const px = size * k;
    // a script the font lacks falls back to the system's font, never to boxes
    ctx.font = `${weight} ${px}px "${family}", sans-serif`;
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(text);
    const up = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? 0.8 * px;
    const down = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? 0.2 * px;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 0.16 * px;
    ctx.shadowOffsetY = 0.04 * px;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, pad * k, pad * k + (px - (up + down)) / 2 + up);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  // a plane seen at a slant stays sharp along it
  texture.anisotropy = 8;
  return { texture, w: canvas.width / k, h: canvas.height / k };
};

/** The words' textures of one scene: made when first drawn, kept while in use and a while after. */
export class Sheets {
  private kept = new Map<string, Sheet>();
  private used = new Set<string>();
  /** A frame starts: nothing is in use yet. */
  begin() {
    this.used.clear();
  }
  get(text: string, w: number, size: number, family: string, weight: number): Sheet {
    const key = `${family}|${weight}|${size.toFixed(2)}|${w.toFixed(2)}|${text}`;
    let sheet = this.kept.get(key);
    // (taken out and put back, so the ones used longest ago come first)
    if (sheet) this.kept.delete(key);
    else sheet = drawWord(text, w, size, family, weight);
    this.kept.set(key, sheet);
    this.used.add(key);
    return sheet;
  }
  /** After a frame: over the count kept, the ones used longest ago and not in this frame are let go of. */
  trim() {
    for (const [key, sheet] of this.kept) {
      if (this.kept.size <= KEPT + this.used.size) break;
      if (this.used.has(key)) continue;
      sheet.texture.dispose();
      this.kept.delete(key);
    }
  }
  clear() {
    for (const sheet of this.kept.values()) sheet.texture.dispose();
    this.kept.clear();
    this.used.clear();
  }
}

/** The glint of the light: a soft upright streak, bright in its middle and gone at every edge. One for the page. */
let glint: CanvasTexture | null = null;
const glintTexture = (): CanvasTexture => {
  if (glint) return glint;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const across = ctx.createLinearGradient(0, 0, size, 0);
    across.addColorStop(0, 'rgba(255,255,255,0)');
    across.addColorStop(0.5, 'rgba(255,255,255,1)');
    across.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, size, size);
    const along = ctx.createLinearGradient(0, 0, 0, size);
    along.addColorStop(0, 'rgba(0,0,0,0)');
    along.addColorStop(0.3, 'rgba(0,0,0,1)');
    along.addColorStop(0.7, 'rgba(0,0,0,1)');
    along.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = along;
    ctx.fillRect(0, 0, size, size);
  }
  glint = new CanvasTexture(canvas);
  glint.colorSpace = SRGBColorSpace;
  return glint;
};

/** How strong the glint is at its strongest, at `light` 1, and how far it leans, radians. */
const GLINT = 0.16;
const LEAN = 0.3;

/* ---------- the planes ---------- */

const flat = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false } as const;

/**
 * The phrases' planes, the oldest first so the phrase being read lies on top: each a group placed by its matrix (the
 * plane's own px, three's y up, to its place before the camera), each word a small plane with its texture, tinted with
 * the word colour (a marked word with the accent), as strong as the plan says, dimmed by the fog when it is left
 * behind, and brightened by the light as it passes; the light's glint rides on the phrase being read.
 */
export const planesOf = (given: { plan: StylePlan; planes: DrawnPlane[]; t: number; sheets: Sheets; family: string; weight: number; word: string; accent: string }): React.ReactNode => {
  const { plan: p, planes, t, sheets, family, weight } = given;
  const count = planes.length;
  return planes
    .map((plane, order) => {
      const words = plane.words.filter(w => w.alpha > 0.003);
      if (!words.length) return null;
      const u = plane.unit;
      const fog = plane.role === 'current' ? 1 : fogOf(p, plane.depth);
      const light = lightAt(p, u, t);
      // (the newest plane is first in the list and last in the picture)
      const layer = 2 * (count - order);
      return (
        <group key={u.id} matrixAutoUpdate={false} matrix={new Matrix4().fromArray(plane.matrix)}>
          {words.map((w, i) => {
            const { piece } = w;
            const sheet = sheets.get(piece.text, piece.w, piece.size, family, weight);
            const pad = ROOM * piece.size;
            return (
              <mesh key={i} position={[piece.u + w.du - pad + sheet.w / 2, -(piece.v - pad + sheet.h / 2), 0]} renderOrder={layer} frustumCulled={false}>
                <planeGeometry args={[sheet.w, sheet.h]} />
                <meshBasicMaterial
                  {...flat}
                  map={sheet.texture}
                  color={new Color(piece.hero && u.accent ? given.accent : given.word).multiplyScalar(litOf(p, light, piece))}
                  opacity={Math.min(1, w.alpha) * fog}
                  side={DoubleSide}
                />
              </mesh>
            );
          })}
          {plane.role === 'current' && p.o.light > 0 && light.glint > 0.01 && (
            <mesh position={[light.band, 0, 0]} rotation={[0, 0, -LEAN]} renderOrder={layer + 1} frustumCulled={false}>
              <planeGeometry args={[0.5 * u.h + 0.12 * u.w, 1.5 * u.h + 0.15 * u.w]} />
              <meshBasicMaterial {...flat} map={glintTexture()} color={given.word} opacity={GLINT * p.o.light * light.glint * Math.min(1, plane.strength)} blending={AdditiveBlending} side={DoubleSide} />
            </mesh>
          )}
        </group>
      );
    })
    .reverse();
};

/* ---------- the dust ---------- */

/** A mote's streak is drawn from this many px long, and is at its strongest from STREAK_FULL px. */
const STREAK_FROM = 1.5;
const STREAK_FULL = 6;

/**
 * The dust, behind every phrase: each mote a dot, and each one that has moved a line from where it is (as strong as
 * the mote) to where it was (nothing), in the word colour. `stamp` names the frame: the points are made anew for it.
 */
export const dustOf = (given: { motes: Mote[]; colour: string; size: number; stamp: number }): React.ReactNode => {
  const { motes, size } = given;
  if (!motes.length) return null;
  const c = new Color(given.colour);
  const dots = new Float32Array(motes.length * 3);
  const dotColours = new Float32Array(motes.length * 4);
  const streaks = motes.filter(m => m.trail >= STREAK_FROM);
  const lines = new Float32Array(streaks.length * 6);
  const lineColours = new Float32Array(streaks.length * 8);
  motes.forEach((m, i) => {
    // three's camera space: y up, z towards the viewer
    dots.set([m.head[0], -m.head[1], -m.head[2]], i * 3);
    dotColours.set([c.r, c.g, c.b, 0.6 * m.alpha], i * 4);
  });
  streaks.forEach((m, i) => {
    lines.set([m.head[0], -m.head[1], -m.head[2], m.tail[0], -m.tail[1], -m.tail[2]], i * 6);
    lineColours.set([c.r, c.g, c.b, 0.85 * m.alpha * Math.min(1, m.trail / STREAK_FULL), c.r, c.g, c.b, 0], i * 8);
  });
  const key = given.stamp.toFixed(4);
  return (
    <>
      <points renderOrder={0} frustumCulled={false}>
        <bufferGeometry key={key}>
          <bufferAttribute attach="attributes-position" args={[dots, 3]} />
          <bufferAttribute attach="attributes-color" args={[dotColours, 4]} />
        </bufferGeometry>
        <pointsMaterial {...flat} size={size} sizeAttenuation={false} vertexColors />
      </points>
      {streaks.length > 0 && (
        <lineSegments renderOrder={0} frustumCulled={false}>
          <bufferGeometry key={key}>
            <bufferAttribute attach="attributes-position" args={[lines, 3]} />
            <bufferAttribute attach="attributes-color" args={[lineColours, 4]} />
          </bufferGeometry>
          <lineBasicMaterial {...flat} vertexColors />
        </lineSegments>
      )}
    </>
  );
};
