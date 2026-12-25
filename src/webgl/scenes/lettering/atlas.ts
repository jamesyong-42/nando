import { LinearFilter, NoColorSpace, Texture } from 'three/webgpu';
import handUrl from '../../../assets/fonts/msdf/hand-this-is.png?url';
import type { FontData } from './font';
import { atlasFiles } from './files';

export { hasAtlas } from './files';

/** A stored picture of distances, as a texture. */
async function fieldTexture(stored: Blob): Promise<Texture> {
  // The picture holds distances, not colours: it must arrive exactly as stored, with no
  // colour conversion, and its fourth channel is not an opacity to multiply by.
  const picture = await createImageBitmap(stored, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const texture = new Texture(picture);
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The atlas for a font weight. Rejects if that weight is not baked or does not load. */
export async function loadAtlas(weight: number): Promise<{ font: FontData; texture: Texture }> {
  const { data, picture } = await atlasFiles(weight);
  return { font: data, texture: await fieldTexture(picture) };
}

/**
 * The handwritten words the wash carries (hand.ts), as a font of one character. Only the
 * wash asks for it, when it starts: rejects if the picture does not load.
 */
export async function loadHand(): Promise<{ font: FontData; texture: Texture }> {
  const [{ default: font }, response] = await Promise.all([
    import('../../../assets/fonts/msdf/hand-this-is.json'),
    fetch(handUrl),
  ]);
  if (!response.ok) throw new Error(`the wash's words: HTTP ${response.status}`);
  return { font, texture: await fieldTexture(await response.blob()) };
}
