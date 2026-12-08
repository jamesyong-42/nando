import { SRGBColorSpace, Texture } from 'three/webgpu';

/**
 * A texture of an <img> that is in the page, with all of its pixels.
 *
 * Never give three.js the element itself. It sizes the texture from `image.width`,
 * which for an image in the page is its layout width in CSS pixels: only that corner
 * of the picture would be copied (and `naturalWidth` is no better, because `srcset`
 * corrects it for density). A bitmap has no layout and is as large as the file.
 *
 * Disposing the texture frees the bitmap too.
 */
export async function pageImageTexture(image: HTMLImageElement): Promise<PageImage> {
  await image.decode();
  const bitmap = await createImageBitmap(image);
  const map = new Texture(bitmap);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  map.addEventListener('dispose', () => bitmap.close());
  return { map, aspect: bitmap.width / bitmap.height };
}

export interface PageImage {
  map: Texture;
  /**
   * Width / height of the picture, from its own pixels. The element's `naturalWidth`
   * and `naturalHeight` are whole CSS pixels, and a little off for a `srcset` rendition.
   */
  aspect: number;
}
