import { LinearFilter, NoColorSpace, Texture } from 'three/webgpu';
import type { FontData } from './font';

/** The baked weights of Space Grotesk (scripts/font-atlas.ts). Each loads only when asked for. */
const FONTS: Readonly<Record<string, () => Promise<{ data: FontData; url: string }>>> = {
  312: async () => ({
    data: (await import('../../../assets/fonts/msdf/space-grotesk-312.json')).default,
    url: (await import('../../../assets/fonts/msdf/space-grotesk-312.png?url')).default,
  }),
  400: async () => ({
    data: (await import('../../../assets/fonts/msdf/space-grotesk-400.json')).default,
    url: (await import('../../../assets/fonts/msdf/space-grotesk-400.png?url')).default,
  }),
  450: async () => ({
    data: (await import('../../../assets/fonts/msdf/space-grotesk-450.json')).default,
    url: (await import('../../../assets/fonts/msdf/space-grotesk-450.png?url')).default,
  }),
  700: async () => ({
    data: (await import('../../../assets/fonts/msdf/space-grotesk-700.json')).default,
    url: (await import('../../../assets/fonts/msdf/space-grotesk-700.png?url')).default,
  }),
};

/** Whether a font weight has an atlas. */
export function hasAtlas(weight: number): boolean {
  return Object.hasOwn(FONTS, String(weight));
}

/** The atlas for a font weight. Rejects if that weight is not baked or does not load. */
export async function loadAtlas(weight: number): Promise<{ font: FontData; texture: Texture }> {
  const load = FONTS[String(weight)];
  if (!load) throw new Error(`no font atlas for weight ${weight}`);
  const { data, url } = await load();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`font atlas: HTTP ${response.status}`);
  // The picture holds distances, not colours: it must arrive exactly as stored, with no
  // colour conversion, and its fourth channel is not an opacity to multiply by.
  const picture = await createImageBitmap(await response.blob(), {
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
