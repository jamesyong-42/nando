import images from '../data/images.json';

interface ImageInfo {
  width: number;
  height: number;
  small?: string;
  smallWidth?: number;
}
const catalog: Record<string, ImageInfo> = images;

export function imageInfo(src?: string) {
  return src ? catalog[src] : undefined;
}
