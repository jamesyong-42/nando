import { describe, expect, it } from 'vitest';
import {
  isOver,
  leanAt,
  readTilt,
  TILT_ANGLE,
  TILT_DEPTH,
  TILT_PROPERTIES,
  TILT_ZOOM,
  tiltStyle,
} from './tilt';

const box = { left: 100, top: 200, width: 400, height: 300 };

/** A stand-in for a card element: readTilt only reads inline custom properties. */
function cardWith(style: Record<string, string>) {
  return { style: { getPropertyValue: (name: string) => style[name] ?? '' } } as HTMLElement;
}

describe('leanAt', () => {
  it('is zero at the centre and ±1 at the edges', () => {
    expect(leanAt(300, 350, box)).toEqual({ x: 0, y: 0 });
    expect(leanAt(100, 200, box)).toEqual({ x: -1, y: -1 });
    expect(leanAt(500, 500, box)).toEqual({ x: 1, y: 1 });
  });

  it('stays within ±1 outside the card', () => {
    expect(leanAt(9000, -9000, box)).toEqual({ x: 1, y: -1 });
  });

  it('is zero for a card without size', () => {
    expect(leanAt(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe('isOver', () => {
  it('tells inside from outside, edges included', () => {
    expect(isOver(100, 200, box)).toBe(true);
    expect(isOver(500, 500, box)).toBe(true);
    expect(isOver(99, 300, box)).toBe(false);
    expect(isOver(300, 501, box)).toBe(false);
  });
});

describe('tiltStyle', () => {
  it('sets every property it lists, and nothing else', () => {
    expect(Object.keys(tiltStyle({ x: 0.3, y: -0.2 }, 1, 400)).sort()).toEqual(
      [...TILT_PROPERTIES].sort(),
    );
  });

  it('leans away under the pointer', () => {
    const right = tiltStyle({ x: 1, y: 0 }, 1, 400);
    // A positive rotateY moves the right edge away from the viewer.
    expect(right['--tilt-ry']).toBe(`${TILT_ANGLE.toFixed(3)}deg`);
    const below = tiltStyle({ x: 0, y: 1 }, 1, 400);
    // A negative rotateX moves the bottom edge away.
    expect(below['--tilt-rx']).toBe(`${(-TILT_ANGLE).toFixed(3)}deg`);
  });

  it('leans a share as far as it is told, and not at all at none', () => {
    expect(tiltStyle({ x: 1, y: 0 }, 1, 400, 2)['--tilt-ry']).toBe(
      `${(TILT_ANGLE * 2).toFixed(3)}deg`,
    );
    expect(tiltStyle({ x: 1, y: -1 }, 1, 400, 0)).toMatchObject({
      '--tilt-rx': '0.000deg',
      '--tilt-ry': '0.000deg',
    });
  });

  it('places the viewer by the size of the card', () => {
    expect(tiltStyle({ x: 0, y: 0 }, 1, 400)['--tilt-distance']).toBe('1000px');
  });

  it('shifts the media against the lean', () => {
    const { shiftX, shiftY, zoom } = readTilt(cardWith(tiltStyle({ x: 1, y: -1 }, 1, 400)));
    expect(shiftX).toBeCloseTo(-TILT_DEPTH);
    expect(shiftY).toBeCloseTo(TILT_DEPTH);
    expect(zoom).toBeCloseTo(1 + TILT_ZOOM);
  });

  it('never shifts the media further than its growth covers', () => {
    for (const hover of [0, 0.1, 0.5, 1, 1.2]) {
      for (const lean of [-1.3, -1, 0.4, 1, 1.3]) {
        const { shiftX, zoom } = readTilt(cardWith(tiltStyle({ x: lean, y: 0 }, hover, 400)));
        // The media box, grown about its centre and then moved, in frame widths.
        expect(0.5 - zoom / 2 + shiftX).toBeLessThanOrEqual(1e-4);
        expect(0.5 + zoom / 2 + shiftX).toBeGreaterThanOrEqual(1 - 1e-4);
      }
    }
  });
});

describe('readTilt', () => {
  it('reads back what tiltStyle wrote', () => {
    const tilt = readTilt(cardWith(tiltStyle({ x: 0.5, y: -0.25 }, 1, 400)));
    expect(tilt.leanX).toBeCloseTo(0.5);
    expect(tilt.leanY).toBeCloseTo(-0.25);
  });

  it('is flat while the effect is off', () => {
    expect(readTilt(cardWith({}))).toEqual({ leanX: 0, leanY: 0, shiftX: 0, shiftY: 0, zoom: 1 });
  });
});
