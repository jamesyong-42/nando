import { describe, expect, it } from 'vitest';
import type { FontData } from './font';
import { buildQuads, ownBox, shownCharacter } from './layout';

/** A 100 × 50 px atlas with A (code 65) in its left half and B in its right half. */
const font: FontData = {
  weight: 700,
  width: 100,
  height: 50,
  size: 40,
  range: 4,
  ascender: 1,
  descender: 0.25,
  stem: 0.05,
  depth: 0.06,
  glyphs: {
    65: [-0.1, -0.8, 0.7, 0.1, 0, 0, 50, 50],
    66: [0, -0.5, 0.5, 0, 50, 12.5, 100, 37.5],
  },
};

describe('shownCharacter', () => {
  it('follows text-transform', () => {
    expect(shownCharacter('a', 'uppercase')).toBe('A');
    expect(shownCharacter('a', 'none')).toBe('a');
    expect(shownCharacter('&', 'uppercase')).toBe('&');
  });

  it('gives up where one character becomes two', () => {
    expect(shownCharacter('ß', 'uppercase')).toBeUndefined();
    expect(shownCharacter('ß', 'none')).toBe('ß');
  });
});

describe('ownBox', () => {
  const box = (left: number, top: number, width: number) => ({ left, top, width });

  it('is the one box a browser reports for a character', () => {
    expect(ownBox([box(12, 40, 30)])).toEqual(box(12, 40, 30));
    expect(ownBox<ReturnType<typeof box>>([])).toBeUndefined();
  });

  it('passes over the empty box Safari puts at the end of the line above', () => {
    // The second line's first letter, as Safari 26 reports it on a phone's opening page.
    expect(ownBox([box(319, -78, 0), box(0, 106, 143)])).toEqual(box(0, 106, 143));
    // And should a browser put an empty one behind the letter instead.
    expect(ownBox([box(0, 106, 143), box(143, 106, 0)])).toEqual(box(0, 106, 143));
  });

  it('keeps the place of what has no width: the last of its boxes', () => {
    expect(ownBox([box(355, 615, 0)])).toEqual(box(355, 615, 0));
    expect(ownBox([box(335, 689, 0), box(336, 689, 0)])).toEqual(box(336, 689, 0));
  });
});

describe('buildQuads', () => {
  it('places each character box from its origin on the baseline, scaled by the font size', () => {
    const quads = buildQuads([{ code: 65, x: 10, baseline: 200, size: 100 }], font);
    // Corners: top-left, top-right, bottom-left, bottom-right.
    expect([...(quads?.positions ?? [])]).toEqual([0, 120, 0, 80, 120, 0, 0, 210, 0, 80, 210, 0]);
    expect([...(quads?.uvs ?? [])]).toEqual([0, 0, 0.5, 0, 0, 1, 0.5, 1]);
    expect([...(quads?.indices ?? [])]).toEqual([0, 2, 1, 1, 2, 3]);
    expect(quads).toMatchObject({ left: 0, top: 120, right: 80, bottom: 210 });
  });

  it('numbers the characters in reading order and skips spaces', () => {
    const quads = buildQuads(
      [
        { code: 65, x: 0, baseline: 100, size: 100 },
        { code: 32, x: 60, baseline: 100, size: 100 },
        { code: 66, x: 90, baseline: 100, size: 100 },
        { code: 65, x: 0, baseline: 220, size: 100 },
      ],
      font,
    );
    expect(quads?.indices).toHaveLength(18);
    expect([...(quads?.orders ?? [])]).toEqual([0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1]);
    expect([...(quads?.uvs.slice(8, 16) ?? [])]).toEqual([0.5, 0.25, 1, 0.25, 0.5, 0.75, 1, 0.75]);
    expect(quads).toMatchObject({ left: -10, top: 20, right: 140, bottom: 230 });
  });

  it('gives each character the middle of its box on the baseline to move about', () => {
    const quads = buildQuads([{ code: 65, x: 10, baseline: 200, size: 100 }], font);
    expect([...(quads?.anchors ?? [])]).toEqual([40, 200, 40, 200, 40, 200, 40, 200]);
  });

  it('groups the characters into lines by their baselines', () => {
    const quads = buildQuads(
      [
        { code: 65, x: 0, baseline: 100, size: 100 },
        { code: 32, x: 60, baseline: 100, size: 100 },
        { code: 66, x: 90, baseline: 100, size: 100 },
        { code: 65, x: 0, baseline: 220, size: 100 },
      ],
      font,
    );
    expect(quads?.lines).toEqual([
      { baseline: 100, left: -10, right: 140, first: 0, count: 2 },
      { baseline: 220, left: -10, right: 70, first: 2, count: 1 },
    ]);
  });

  it('is undefined when the font lacks a character', () => {
    expect(buildQuads([{ code: 67, x: 0, baseline: 0, size: 10 }], font)).toBeUndefined();
  });

  it('draws nothing for an empty title', () => {
    expect(buildQuads([], font)?.indices).toHaveLength(0);
  });
});
