import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACID,
  contrast,
  cueOn,
  INK,
  isColour,
  nearest,
  PAPER,
  paperProperties,
  papers,
  ratio,
  READABLE,
  refusal,
} from './colours';
import { colours as shape } from './schema';

const css = (file: string) =>
  readFileSync(new URL(`../styles/${file}`, import.meta.url), 'utf8').replaceAll(/\s+/g, ' ');

describe('the contrast of two colours', () => {
  it('is what WCAG says, whichever comes first', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrast('#ffffff', '#767676')).toBe(contrast('#767676', '#ffffff'));
  });

  it('is never rounded up to enough', () => {
    expect(ratio(4.49)).toBe('4.4');
    expect(ratio(4.5)).toBe('4.5');
  });
});

describe('a background', () => {
  it('may be the original’s, white, or another light colour', () => {
    for (const paper of [...Object.values(PAPER), '#ffffff', '#c8c8c8', '#ffb3c7', '#a8e6cf']) {
      expect(refusal(paper), paper).toBeUndefined();
    }
  });

  it('is refused where the blue text could not be read', () => {
    for (const paper of ['#000000', '#808080', '#bdbdbd', '#ff0000', INK]) {
      expect(refusal(paper), paper).toMatch(/too dark for the blue text/);
    }
  });

  it('is refused where the yellow headings would disappear', () => {
    for (const paper of [ACID, '#f0ff66', '#d5f000']) {
      expect(refusal(paper), paper).toMatch(/yellow of the headings/);
    }
  });

  it('that will do is found near one that will not', () => {
    for (const paper of ['#000000', '#1a2b3c', '#bdbdbd', '#ff0000', INK, ACID]) {
      expect(isColour(nearest(paper))).toBe(true);
      expect(refusal(nearest(paper)), paper).toBeUndefined();
    }
    expect(nearest('#ffb3c7')).toBe('#ffb3c7');
    expect(contrast(nearest('#bdbdbd'), INK)).toBeLessThan(READABLE + 0.2);
  });

  it('that will do is one for the colours of `prefers-contrast: more` as well', () => {
    const block = /prefers-contrast: more\) \{ :root \{(.*?)\}/.exec(css('base.css'))?.[1] ?? '';
    const strong = [...block.matchAll(/--(?:acid|ink): (#[0-9a-f]{6})/g)].map((match) => match[1]);
    expect(strong).toHaveLength(2);
    for (const colour of strong) {
      // Both darker than the ink: what the ink can be read on, they can.
      expect(contrast('#ffffff', colour ?? '')).toBeGreaterThan(contrast('#ffffff', INK));
    }
  });
});

describe('src/data/colours.json', () => {
  it('names one colour, or two', () => {
    expect(shape.safeParse({ paper: '#ffffff' }).success).toBe(true);
    expect(shape.safeParse({ paper: '#ffffff', phonePaper: '#dedede' }).success).toBe(true);
    expect(papers({ paper: '#ffffff' })).toEqual({ desktop: '#ffffff', phone: '#ffffff' });
  });

  it('is refused with the reason in words', () => {
    const dark = shape.safeParse({ paper: '#ffffff', phonePaper: '#222222' });
    expect(dark.error?.issues[0]?.message).toBe(refusal('#222222'));
    for (const wrong of ['white', '#fff', '#FFFFFF', '#ffffff00', 'red;}']) {
      expect(shape.safeParse({ paper: wrong }).success, wrong).toBe(false);
    }
    expect(shape.safeParse({}).success).toBe(false);
    expect(shape.safeParse({ paper: '#ffffff', ink: '#000000' }).success).toBe(false);
  });
});

describe('what a page’s root says', () => {
  const said = (colours: Parameters<typeof paperProperties>[0]) =>
    Object.fromEntries(Object.entries(paperProperties(colours)).filter(([, value]) => value));

  it('is nothing for the original colours', () => {
    expect(said({ paper: PAPER.desktop, phonePaper: PAPER.phone })).toEqual({});
  });

  it('is the background of each layout that has another, and the cue’s colour on it', () => {
    expect(said({ paper: '#ffffff', phonePaper: PAPER.phone })).toEqual({
      '--paper-desktop': '#ffffff',
      '--cue-desktop': '#ffe100',
    });
    expect(said({ paper: PAPER.desktop })).toEqual({
      '--paper-phone': PAPER.desktop,
      '--cue-phone': '#e6bf00',
    });
  });

  it('starts from what the styles say', () => {
    const base = css('base.css');
    expect(base).toContain(`--paper: var(--paper-desktop, ${PAPER.desktop});`);
    expect(base).toContain(`--paper: var(--paper-phone, ${PAPER.phone});`);
    expect(base).toContain(`--ink: ${INK};`);
    expect(base).toContain(`--acid: ${ACID};`);
    const cue = css('components/scroll-cue.css');
    expect(cue).toContain(`color: var(--cue-desktop, ${cueOn(PAPER.desktop)});`);
    expect(cue).toContain(`color: var(--cue-phone, ${cueOn(PAPER.phone)});`);
  });
});

describe('the scroll cue', () => {
  it('comes out as the ink, as near as a channel can get', () => {
    const channels = (colour: string) =>
      [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
    for (const paper of ['#ffffff', PAPER.desktop, '#ffd000', '#c8c8ff']) {
      const ground = channels(paper);
      const seen = channels(cueOn(paper)).map((value, at) => Math.abs((ground[at] ?? 0) - value));
      // Red and green are the ink's own; the blue is at least half-way to it.
      expect(seen.slice(0, 2), paper).toEqual([0, 0x1e]);
      expect(seen[2], paper).toBeGreaterThanOrEqual(128);
    }
  });
});
