/**
 * make-remotion-animation-styles: one shot drawn in many animation styles, each style a look.
 * A project imports it by name: `@mediamake/skills/make-remotion-animation-styles/engine`.
 */
export { shotScene, styledShot, type ShotFrame, type ShotStyle, type StyledShotOptions } from './StyledShot';
export { drawSafeZone, rng, safeZone, stepped, texture, type Zone } from './draw';
export { bounds, centroid, clamp, ellipse, inflate, lerp, mix, noise, quad, rot, smooth, trace, type Poly, type Pt } from './geo';
