import { describe, expect, it } from 'vitest';
import { cannotLean, GENTLE, leanOf, rises, travelOf, turned } from './panel-effects';
import { panel } from './schema';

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
const film = { ...position, type: 'film' as const, vimeo: '1', label: 'A film' };
const copy = { ...position, type: 'copy' as const, paragraphs: ['Text'] };

describe('the schema', () => {
  it('has a switch each for pictures and videos, and none for text', () => {
    const switches = { parallax: true, tilt: false, rise: false };
    for (const item of [image, clip, film]) {
      expect(panel.safeParse({ ...item, ...switches }).success).toBe(true);
      // Left out they stay out: what that means is said in panel-effects.ts.
      expect(panel.parse(item)).not.toHaveProperty('parallax');
    }
    expect(panel.safeParse({ ...copy, rise: true }).success).toBe(false);
  });
});

describe('travelOf', () => {
  it('is the travel in the file, each canvas its own', () => {
    const item = { ...image, motion: { y: -100 }, phoneMotion: { y: -20 } };
    expect(travelOf(item, 'desktop')).toEqual({ y: -100 });
    expect(travelOf(item, 'phone')).toEqual({ y: -20 });
    expect(travelOf(image, 'desktop')).toBeUndefined();
    expect(travelOf({ ...copy, motion: { y: -100 } }, 'desktop')).toEqual({ y: -100 });
  });

  it('goes with the switch, and comes back with it', () => {
    const item = { ...image, motion: { y: -100 } };
    expect(travelOf({ ...item, parallax: false }, 'desktop')).toBeUndefined();
    expect(travelOf({ ...item, parallax: true }, 'desktop')).toEqual({ y: -100 });
    expect(travelOf({ ...item, parallax: true }, 'phone')).toBe(GENTLE);
  });
});

describe('leanOf', () => {
  it('is for every picture and silent loop that stands on the page', () => {
    expect(leanOf(image)).toBe('frame');
    expect(leanOf({ ...image, src: '/media/a/turn.gif' })).toBe('frame');
    expect(leanOf(clip)).toBe('frame');
    expect(leanOf({ ...clip, autoplay: false })).toBe('frame');
  });

  it('leans a drawing and a cut-out whole', () => {
    expect(leanOf(image, true)).toBe('whole');
    expect(leanOf({ ...image, src: '/media/a/art.SVG' })).toBe('whole');
  });

  it('is off where the panel says so, and where it cannot be', () => {
    expect(leanOf({ ...image, tilt: false })).toBeUndefined();
    expect(cannotLean({ ...image, tilt: false })).toBeUndefined();
    expect(cannotLean(film)).toBe('controls');
    expect(cannotLean({ ...clip, muted: false })).toBe('controls');
    expect(cannotLean({ ...image, frame: [-2, 420, 1028, 720] })).toBe('sides');
    expect(cannotLean({ ...image, phoneOnly: true })).toBe('phone');
    expect(leanOf({ ...film, tilt: true })).toBeUndefined();
  });

  it('is off for a panel that stands turned, on either canvas', () => {
    expect(turned(image)).toBe(false);
    expect(turned({ ...image, angle: 0, phoneAngle: 0 })).toBe(false);
    expect(cannotLean({ ...image, angle: 12 })).toBe('turned');
    expect(cannotLean({ ...clip, phoneAngle: 90 })).toBe('turned');
    expect(leanOf({ ...image, angle: -4, tilt: true })).toBeUndefined();
  });
});

describe('rises', () => {
  it('is for every picture and video, and no text', () => {
    for (const item of [image, clip, film]) expect(rises(item, 'desktop')).toBe(true);
    expect(rises(copy, 'desktop')).toBe(false);
    expect(rises({ ...image, parallax: true }, 'desktop')).toBe(true);
    expect(rises({ ...image, motion: { y: -145 } }, 'desktop')).toBe(true);
  });

  it('leaves out one whose travel is an arrival already, on that canvas', () => {
    for (const motion of [{ fromScale: 110 }, { x: -170 }, { y: 80 }, { fade: true }]) {
      const item = { ...image, motion };
      expect(rises(item, 'desktop')).toBe(false);
      expect(rises(item, 'phone')).toBe(true);
      expect(rises({ ...item, parallax: false }, 'desktop')).toBe(true);
      expect(rises({ ...item, rise: true }, 'desktop')).toBe(true);
    }
    // One that only starts in the middle of the window is standing still as it comes in.
    expect(rises({ ...image, motion: { fromScale: 60, at: 'center' } }, 'desktop')).toBe(true);
  });

  it('is off where the panel says so', () => {
    expect(rises({ ...image, rise: false }, 'desktop')).toBe(false);
  });
});
