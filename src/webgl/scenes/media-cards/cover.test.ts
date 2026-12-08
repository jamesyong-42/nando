import { describe, expect, it } from 'vitest';
import { coverBox, coverFit, cropFit, layoutUnits, paintedFit } from './cover';

describe('coverFit', () => {
  it('shows all of a picture with the frame’s shape', () => {
    expect(coverFit(0.5, 0.5)).toEqual({ x: 1, y: 1, centreX: 0.5, centreY: 0.5 });
  });

  it('crops the sides of a picture that is wider than its frame', () => {
    // A 16:9 film in a 315 × 540 card shows about a third of its width.
    const fit = coverFit(315 / 540, 16 / 9);
    expect(fit.y).toBe(1);
    expect(fit.x).toBeCloseTo(0.328, 3);
  });

  it('crops the top and bottom of a picture that is taller than its frame', () => {
    expect(coverFit(1, 0.5)).toMatchObject({ x: 1, y: 0.5 });
  });

  it('falls back to the whole picture while sizes are unknown', () => {
    expect(coverFit(0, 1)).toMatchObject({ x: 1, y: 1 });
    expect(coverFit(1, Number.NaN)).toMatchObject({ x: 1, y: 1 });
  });
});

describe('cropFit', () => {
  /** Where a point of the frame (0…1) lies on the picture, one way. */
  const on = (share: number, centre: number, at: number) => (at - 0.5) * share + centre;

  it('shows all of a picture that is not cropped', () => {
    expect(cropFit(0, 0, 100, 100)).toEqual({ x: 1, y: 1, centreX: 0.5, centreY: 0.5 });
  });

  it('shows the part of the picture that the page does', () => {
    // The middle third across and the lower half down, as cropStyle([33.3, 50, 33.3, 50])
    // writes it: left −100%, top −100%, three times as wide and twice as tall.
    const fit = cropFit(-100, -100, 300, 200);
    if (!fit) throw new Error('a crop was expected');
    expect(on(fit.x, fit.centreX, 0)).toBeCloseTo(1 / 3);
    expect(on(fit.x, fit.centreX, 1)).toBeCloseTo(2 / 3);
    expect(on(fit.y, fit.centreY, 0)).toBeCloseTo(0.5);
    expect(on(fit.y, fit.centreY, 1)).toBeCloseTo(1);
  });

  it('is undefined for a crop it cannot read', () => {
    expect(cropFit(Number.NaN, 0, 100, 100)).toBeUndefined();
    expect(cropFit(0, 0, 0, 100)).toBeUndefined();
  });
});

describe('paintedFit', () => {
  const span = (start: number, length: number) => ({ start, length });

  it('agrees with cropFit where the boxes lie on whole pixels', () => {
    // A 400 × 200 frame, and a picture three times as wide and twice as tall, one frame
    // to the left and above.
    const frame = { x: span(100, 400), y: span(50, 200) };
    const picture = { x: span(-300, 1200), y: span(-150, 400) };
    const painted = paintedFit(frame, picture);
    const reckoned = cropFit(-100, -100, 300, 200);
    expect(painted?.x).toBeCloseTo(reckoned?.x ?? 0);
    expect(painted?.y).toBeCloseTo(reckoned?.y ?? 0);
    expect(painted?.centreX).toBeCloseTo(reckoned?.centreX ?? 0);
    expect(painted?.centreY).toBeCloseTo(reckoned?.centreY ?? 0);
  });

  it('follows the pixels the picture is painted in, not its reckoned box', () => {
    // The picture's box is reckoned from −1.2 to 251.9 down the frame; it is painted
    // from −1 to 252, one pixel above the frame and one below.
    const fit = paintedFit(
      { x: span(0, 441), y: span(0, 251) },
      { x: span(0, 441), y: span(-1, 253) },
    );
    expect(fit?.y).toBeCloseTo(251 / 253);
    expect(fit?.centreY).toBeCloseTo(0.5);
    expect(fit?.x).toBe(1);
  });

  it('is undefined for a box that is not laid out', () => {
    expect(
      paintedFit({ x: span(0, 0), y: span(0, 10) }, { x: span(0, 10), y: span(0, 10) }),
    ).toBeUndefined();
  });
});

describe('coverBox', () => {
  const frame = { left: 100, top: 40, width: 400, height: 200 };

  it('is the frame for a picture of its shape', () => {
    expect(coverBox(frame, 2)).toEqual(frame);
  });

  it('reaches past the sides for a wider picture, and past top and bottom for a taller one', () => {
    expect(coverBox(frame, 4)).toEqual({ left: -100, top: 40, width: 800, height: 200 });
    expect(coverBox(frame, 1)).toEqual({ left: 100, top: -60, width: 400, height: 400 });
  });

  it('agrees with coverFit', () => {
    const box = coverBox(frame, 4);
    const fit = coverFit(2, 4);
    expect(frame.width / box.width).toBeCloseTo(fit.x);
    expect(frame.height / box.height).toBeCloseTo(fit.y);
  });

  it('is the frame while sizes are unknown', () => {
    expect(coverBox(frame, Number.NaN)).toEqual(frame);
  });
});

describe('layoutUnits', () => {
  it('puts a length back on the 64ths it was laid out in', () => {
    // 100.5 px, moved down the page by a fraction and back: just short of the half.
    const moved = 100.5 + 40.759516650971875 - 40.759516650971875;
    expect(Math.round(layoutUnits(moved))).toBe(101);
    expect(layoutUnits(12.3456)).toBeCloseTo(12.34375);
  });
});
