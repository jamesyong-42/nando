import { describe, expect, it } from 'vitest';
import { HAND, isHandInPlace } from './wash-lead';

const panel = { type: 'image', src: HAND.src, frame: [...HAND.frame] };

describe('the page’s own “this is”', () => {
  it('is the wash’s where it is that picture, in that place', () => {
    expect(isHandInPlace(panel)).toBe(true);
    expect(isHandInPlace({ ...panel, parallax: false })).toBe(true);
  });

  it('is a picture like any other once it is moved or resized', () => {
    const [left, top, width, height] = HAND.frame;
    expect(isHandInPlace({ ...panel, frame: [left + 1, top, width, height] })).toBe(false);
    expect(isHandInPlace({ ...panel, frame: [left, top, width * 2, height * 2] })).toBe(false);
  });

  it('or travels, is cropped, or is on the phone’s canvas only', () => {
    expect(isHandInPlace({ ...panel, motion: { y: 60, speed: 0.2 } })).toBe(false);
    expect(isHandInPlace({ ...panel, parallax: true })).toBe(false);
    expect(isHandInPlace({ ...panel, crop: [0, 0, 47, 21.5] })).toBe(false);
    expect(isHandInPlace({ ...panel, phoneOnly: true })).toBe(false);
  });

  it('and no other picture or panel is', () => {
    expect(
      isHandInPlace({ ...panel, src: '/media/projects/wonderful-mixes/images/other.svg' }),
    ).toBe(false);
    expect(isHandInPlace({ ...panel, type: 'copy' })).toBe(false);
  });
});
