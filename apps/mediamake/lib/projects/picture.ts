import { isImage, type BrandAsset, type BrandMarks } from '@/lib/brand-kit';

/**
 * A space's picture: the one its owner chose in its Settings tab, shown wherever the space is (its
 * page, its card, its tab). It is always a file the space already keeps in MediaMake's storage: an
 * image of its brand kit, an image of its media, or one uploaded for this (`…/projects/<id>/picture/…`).
 * A space without one is shown with its brand kit's logo, as before.
 */

export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;

/** What a browser may upload as a picture. */
export const PICTURE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
export const PICTURE_ACCEPT = Object.keys(PICTURE_TYPES).join(',');

/** Why a file can't be uploaded as a picture, or null when it can. */
export function pictureFileProblem(file: { type?: string; size?: number }): string | null {
  if (!file.type || !PICTURE_TYPES[file.type]) return 'Pick a PNG, JPG, WebP or GIF picture';
  if (!(Number(file.size) > 0)) return 'That file is empty';
  if (Number(file.size) > PICTURE_MAX_BYTES) return `Pick a picture of ${PICTURE_MAX_BYTES / 1024 / 1024} MB or less`;
  return null;
}

export type PictureSource = 'brand' | 'media' | 'upload';

/** The path of a link, decoded, or null when it is not an https link. */
function pathOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
}

/**
 * Where a chosen picture comes from, or null when it is not one this space may use: an image of its
 * brand kit, or an image under the space's own media or picture folder in MediaMake's storage
 * (`storageBase`, the start of every public link, as the upload routes give them).
 */
export function pictureSource(url: unknown, space: { projectId: string; kitAssets?: Pick<BrandAsset, 'path' | 'url'>[]; storageBase: string }): PictureSource | null {
  if (typeof url !== 'string' || !url.trim() || url.length > 2048) return null;
  const value = url.trim();
  if ((space.kitAssets ?? []).some(asset => asset.url === value && isImage(asset.path))) return 'brand';
  const path = pathOf(value);
  if (!path || path.split('/').includes('..')) return null;
  if (!space.storageBase || !value.startsWith(space.storageBase)) return null;
  if (!isImage(path)) return null;
  if (path.includes(`/projects/${space.projectId}/picture/`)) return 'upload';
  if (path.includes(`/projects/${space.projectId}/media/`)) return 'media';
  return null;
}

/** The marks a space is shown with: its brand kit's, and the picture chosen for it when there is one. */
export function spaceMarks(brand: BrandMarks | undefined, picture: string | undefined | null): BrandMarks | undefined {
  if (!picture) return brand;
  return { ...brand, picture };
}

/** The small square a space is shown with: its picture, else its brand kit's favicon, else its logo. */
export const markOf = (brand: BrandMarks | undefined | null): string | undefined => brand?.picture ?? brand?.favicon ?? brand?.logo;
