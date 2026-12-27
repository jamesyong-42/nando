import { describe, expect, it } from 'vitest';
import { corners, PICTURE_RADIUS } from './corners';
import { panel } from './schema';

const picture = (extra: Record<string, unknown> = {}) =>
  panel.parse({
    type: 'image',
    src: '/media/projects/x/images/a.webp',
    alt: '',
    frame: [100, 0, 400, 300],
    phoneFrame: [20, 0, 280, 210],
    layer: 1,
    ...extra,
  });
const film = (extra: Record<string, unknown> = {}) =>
  panel.parse({
    type: 'film',
    vimeo: '1',
    label: 'A film',
    frame: [152, 420, 702, 395],
    phoneFrame: [20, 700, 280, 156],
    layer: 1,
    ...extra,
  });

describe('corners', () => {
  it('rounds a picture as the original does, on both canvases', () => {
    expect(corners(picture())).toEqual({ desktop: PICTURE_RADIUS, phone: PICTURE_RADIUS });
  });

  it('leaves a picture as wide as its canvas alone, there only', () => {
    expect(corners(picture({ frame: [-2, 0, 1028, 600] }))).toEqual({
      desktop: 0,
      phone: PICTURE_RADIUS,
    });
    expect(corners(picture({ phoneFrame: [0, 0, 319, 200] }))).toEqual({
      desktop: PICTURE_RADIUS,
      phone: 0,
    });
    // One that only leaves the canvas on one side still has corners to see.
    expect(corners(picture({ phoneFrame: [0, 0, 300, 200] })).phone).toBe(PICTURE_RADIUS);
  });

  it('has no corners on a phone for a panel without a place there', () => {
    expect(corners(picture({ phoneFrame: undefined })).phone).toBe(0);
  });

  it('does not round a drawing or a cut-out', () => {
    expect(corners(picture(), true)).toEqual({ desktop: 0, phone: 0 });
  });

  it('rounds anything else only where its panel says so', () => {
    expect(corners(film())).toEqual({ desktop: 0, phone: 0 });
    expect(corners(film({ radius: 10 }))).toEqual({ desktop: 10, phone: 10 });
    expect(corners(film({ radius: 20, phoneRadius: 10 }))).toEqual({ desktop: 20, phone: 10 });
    expect(corners(film({ phoneRadius: 10 }))).toEqual({ desktop: 0, phone: 10 });
  });

  it('rounds what is as wide as the desktop canvas where its panel says how far', () => {
    expect(corners(picture({ radius: 5, frame: [-2, 420, 1028, 720] })).desktop).toBe(5);
    expect(corners(film({ radius: 10, frame: [-6, 424, 1034, 580] })).desktop).toBe(10);
    // Said to have none, it has none.
    expect(corners(picture({ radius: 0, frame: [-2, 420, 1028, 720] })).desktop).toBe(0);
  });

  it('never rounds what is as wide as a phone, whatever its panel says', () => {
    expect(corners(picture({ radius: 5, phoneFrame: [0, 0, 320, 200] })).phone).toBe(0);
    expect(corners(film({ radius: 10, phoneFrame: [-120, 0, 562, 321] })).phone).toBe(0);
  });

  it('lets a panel take the rounding off its picture', () => {
    expect(corners(picture({ radius: 0 }))).toEqual({ desktop: 0, phone: 0 });
  });
});
