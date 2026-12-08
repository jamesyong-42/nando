import { LinearFilter, NoColorSpace, Texture } from 'three/webgpu';
import type { FontData } from './font';
import { atlasFiles } from './files';

export { hasAtlas } from './files';

/** The atlas for a font weight. Rejects if that weight is not baked or does not load. */
export async function loadAtlas(weight: number): Promise<{ font: FontData; texture: Texture }> {
  const { data, picture: stored } = await atlasFiles(weight);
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
  return { font: data, texture };
}
