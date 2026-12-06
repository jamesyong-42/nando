import { images, type ImageInfo } from '../data';

/** Intrinsic size and optional small rendition of a published image. */
export function imageInfo(src: string | undefined): ImageInfo | undefined {
  return src === undefined ? undefined : images[src];
}

/** A `srcset` with the small rendition and the original, or undefined if there is none. */
export function srcsetFor(src: string): string | undefined {
  const image = imageInfo(src);
  return image?.small && image.smallWidth
    ? `${image.small} ${image.smallWidth}w, ${src} ${image.width}w`
    : undefined;
}
