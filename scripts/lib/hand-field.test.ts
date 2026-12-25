import { describe, expect, it } from 'vitest';
import {
  distanceTo,
  edgeOf,
  fieldOf,
  flatten,
  maskOf,
  pathsOf,
  strokesOf,
  winding,
  within,
} from './hand-field.ts';

/** A square, 10 units a side, drawn clockwise on a page whose y runs down. */
const SQUARE = 'M0 0L10 0L10 10L0 10Z';
/** A bar across its middle that reaches out of it on both sides, drawn the other way round. */
const BAR = 'M-5 4L-5 6L15 6L15 4Z';

describe('an outline', () => {
  it('is read from the paths of a picture, in order', () => {
    const svg = `<svg><g><path d="${SQUARE}" fill="#00f"/><path fill="red" d="${BAR}"/></g></svg>`;
    expect(pathsOf(svg)).toEqual([SQUARE, BAR]);
  });

  it('is followed in pieces no longer than asked, and closed', () => {
    const pieces = flatten(SQUARE, 1);
    expect(pieces).toHaveLength(40);
    expect(pieces.every(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) <= 1 + 1e-9)).toBe(true);
    expect(pieces.at(-1)?.slice(2)).toEqual([0, 0]);
  });

  it('follows a curve through its ends', () => {
    const pieces = flatten('M0 0C0 10 10 10 10 0Z', 0.5);
    expect(pieces[0]?.slice(0, 2)).toEqual([0, 0]);
    const top = Math.max(...pieces.map(([, , , y]) => y));
    // The curve reaches three quarters of the way to its control points.
    expect(top).toBeCloseTo(7.5, 1);
    expect(pieces.every(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) <= 0.5 + 1e-9)).toBe(
      true,
    );
  });

  it('refuses what it cannot read', () => {
    expect(() => flatten('M0 0A5 5 0 0 1 10 0Z', 1)).toThrow(/does not read/);
  });

  it('goes round what is inside it, whichever way it was drawn', () => {
    expect(Math.abs(winding(flatten(SQUARE, 1), 5, 5))).toBe(1);
    expect(Math.abs(winding(flatten(BAR, 1), 5, 5))).toBe(1);
    expect(winding(flatten(SQUARE, 1), 11, 5)).toBe(0);
    expect(winding(flatten(SQUARE, 1), 5, -1)).toBe(0);
  });
});

describe('strokes that lie over one another', () => {
  const outlines = [flatten(SQUARE, 0.25), flatten(BAR, 0.25)];

  it('are one drawing, though they were drawn opposite ways round', () => {
    expect(within(outlines, 5, 5)).toBe(true);
    expect(within(outlines, -3, 5)).toBe(true);
    expect(within(outlines, -3, 8)).toBe(false);
  });

  it('have an edge without the pieces that lie inside another stroke', () => {
    const edge = edgeOf(outlines);
    // Nothing of the bar's long sides is left where it crosses the square…
    expect(edge.some(([x0, y0, x1]) => (y0 === 4 || y0 === 6) && x0 > 0.5 && x1 < 9.5)).toBe(false);
    // …nor of the square's sides where the bar goes through them.
    expect(edge.some(([x0, y0, , y1]) => x0 === 0 && y0 > 4.3 && y1 < 5.7)).toBe(false);
    // The middle of the crossing is as deep as the square, not as the bar.
    expect(distanceTo(edge, 5, 5)).toBeCloseTo(5, 5);
    expect(distanceTo(edge, 5, 1)).toBeCloseTo(1, 5);
  });
});

describe('the picture of distances', () => {
  const field = fieldOf([flatten(SQUARE, 0.25)], 10, 10, 2, 2);

  it('has room around the drawing, and is positive inside', () => {
    expect([field.width, field.height]).toEqual([28, 28]);
    const at = (x: number, y: number) =>
      field.distances[Math.floor((y + 2) * 2) * field.width + Math.floor((x + 2) * 2)] ?? NaN;
    expect(at(5, 5)).toBeCloseTo(4.75, 5);
    expect(at(-1, 5)).toBeCloseTo(-0.75, 5);
    expect(at(0.1, 0.1)).toBeCloseTo(0.25, 5);
  });

  it('says how deep the drawing is', () => {
    const { stem, depth } = strokesOf(field);
    expect(depth).toBeCloseTo(4.75, 5);
    expect(stem).toBeGreaterThan(0);
    expect(stem).toBeLessThanOrEqual(depth);
  });
});

describe('the mask', () => {
  it('is the paths, rounded, in a url that CSS takes', () => {
    const mask = maskOf(
      ['M10.0755 2.8332C9.30116 7.29111 6.69092 34.3582 16.525 26.5476Z'],
      94,
      43,
    );
    expect(mask).toBe(
      `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 94 43'%3E` +
        `%3Cpath d='M10.08 2.83C9.3 7.29 6.69 34.36 16.52 26.55Z'/%3E%3C/svg%3E")`,
    );
  });
});
