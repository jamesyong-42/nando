import { describe, expect, it } from 'vitest';
import { panelCard } from './cards';

const position = { frame: [18, 1080, 484, 275] as [number, number, number, number], layer: 5 };
const image = { ...position, type: 'image' as const, src: '/media/a/picture.webp', alt: '' };
const clip = {
  ...position,
  type: 'clip' as const,
  src: '/media/a/loop.mp4',
  label: 'A loop',
  loop: true,
  autoplay: true,
  muted: true,
};

describe('panelCard', () => {
  it('makes cards of pictures and silent loops that stand on the page', () => {
    expect(panelCard(image)).toBe('framed');
    expect(panelCard(clip)).toBe('framed');
  });

  it('tells apart the ones that run off the sides of the page', () => {
    expect(panelCard({ ...image, frame: [-2, 420, 1028, 720] })).toBe('bleed');
    expect(panelCard({ ...image, frame: [0, 1980, 1028, 567] })).toBe('bleed');
    expect(panelCard({ ...image, frame: [0, 1980, 1024, 567] })).toBe('framed');
  });

  it('leaves cut-outs, drawings and animations to the page', () => {
    expect(panelCard(image, true)).toBeUndefined();
    expect(panelCard({ ...image, src: '/media/a/art.svg' })).toBeUndefined();
    expect(panelCard({ ...image, src: '/media/a/turn.GIF' })).toBeUndefined();
  });

  it('leaves clips with controls of their own alone', () => {
    expect(panelCard({ ...clip, autoplay: false })).toBeUndefined();
    expect(panelCard({ ...clip, muted: false })).toBeUndefined();
  });

  it('leaves a panel that stands turned to the page, on either canvas', () => {
    expect(panelCard({ ...image, angle: 0 })).toBe('framed');
    expect(panelCard({ ...image, angle: 7 })).toBeUndefined();
    expect(panelCard({ ...clip, phoneAngle: 90 })).toBeUndefined();
  });

  it('leaves everything else alone', () => {
    expect(panelCard({ ...image, phoneOnly: true })).toBeUndefined();
    expect(panelCard({ ...position, type: 'copy', paragraphs: ['Text'] })).toBeUndefined();
    expect(
      panelCard({
        ...position,
        type: 'film',
        vimeo: '123',
        label: 'A film',
        autoplay: false,
        loop: false,
      }),
    ).toBeUndefined();
    expect(
      panelCard({
        ...position,
        type: 'slides',
        images: ['/media/a/1.webp'],
        label: 'S',
        interval: 3,
      }),
    ).toBeUndefined();
  });
});
