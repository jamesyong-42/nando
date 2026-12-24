import { describe, expect, it } from 'vitest';
import {
  captionStyle,
  carriedRules,
  cropStyle,
  desktopCqw,
  frameStyle,
  marqueeSeconds,
  phoneCqw,
  phoneFrameStyle,
  phoneHeadingCarried,
  phoneHeadingStyle,
  phoneTop,
  RULED,
} from './layout';

describe('canvas units', () => {
  it('maps the 1024-unit desktop canvas onto container width', () => {
    expect(desktopCqw(1024)).toBe('100cqw');
    expect(desktopCqw(512)).toBe('50cqw');
  });

  it('maps the 320-unit phone canvas onto container width', () => {
    expect(phoneCqw(320)).toBe('100cqw');
    expect(phoneCqw(80)).toBe('25cqw');
  });
});

describe('frameStyle', () => {
  it('places a frame with percentages horizontally and cqw vertically', () => {
    expect(frameStyle([102.4, 204.8, 512, 256])).toEqual({
      '--x': '10%',
      '--y': '20cqw',
      '--width': '50%',
      '--aspect': '2',
    });
  });

  it('keeps the exact strings the original layout produced', () => {
    // Regression guard: the published collages depend on these exact values.
    expect(frameStyle([17, 170.13, 316, 540])['--x']).toBe(`${17 / 10.24}%`);
  });
});

describe('phoneFrameStyle', () => {
  it('places a frame on the 320-unit canvas', () => {
    expect(phoneFrameStyle([32, 64, 160, 320])).toEqual({
      '--phone-x': '10%',
      '--phone-y': '20cqw',
      '--phone-width': '50%',
      '--phone-height': '100cqw',
    });
  });
});

describe('a gallery card’s caption', () => {
  it('keeps its distance to the card’s foot, whatever place the card is dealt to', () => {
    expect(captionStyle({ phoneFrame: [20, 0, 160, 480], captionPosition: [5, 80, 50] })).toEqual({
      '--caption-x': '5%',
      '--caption-y': 'calc(100% - 30cqw)',
      '--caption-width': '25cqw',
    });
  });

  it('starts at the card’s top where the file does not say', () => {
    expect(captionStyle({ phoneFrame: [40, 0, 240, 426] })).toEqual({
      '--caption-x': '0%',
      '--caption-y': '0%',
      '--caption-width': '75cqw',
    });
  });
});

describe('a phone heading', () => {
  it('says where it is set and how far its lettering reaches, in plain canvas units', () => {
    expect(phoneHeadingStyle([-89, 268, 502, 120], [77, 429])).toEqual({
      '--head-x': '-89',
      '--head-y': '268',
      '--head-w': '502',
      '--head-h': '120',
      '--head-from': '77',
      '--head-to': '429',
    });
  });

  it('takes the longest lettering of the original for a page that does not say', () => {
    expect(phoneHeadingStyle([-89, 268, 502, 120])).toMatchObject({
      '--head-from': '47',
      '--head-to': '580',
    });
  });

  it('is carried by a link in the same order, before the heading as written', () => {
    const heading = { frame: [-89, 268, 502, 120] as const, title: 'A|B\nC' };
    expect(phoneHeadingCarried({ ...heading, frame: [...heading.frame], ink: [77, 429] })).toBe(
      '-89,268,502,120,77,429|A|B\nC',
    );
    expect(phoneHeadingCarried({ ...heading, frame: [...heading.frame] })).toBe(
      '-89,268,502,120,47,580|A|B\nC',
    );
  });
});

describe('phoneTop', () => {
  it('is a frame\u2019s own top while it lies as it is drawn', () => {
    expect(phoneTop([0, 600, 320, 200])).toBe(600);
  });

  it('is higher for a frame on its side, by half of what it is longer than tall', () => {
    expect(phoneTop([-60, 700, 440, 240], 90)).toBeCloseTo(600);
    expect(phoneTop([-60, 700, 440, 240], -90)).toBeCloseTo(600);
  });

  it('counts the size a panel has before its travel starts', () => {
    expect(phoneTop([0, 600, 320, 200], 0, 1.2)).toBeCloseTo(580);
    expect(phoneTop([0, 600, 320, 200], 0, 0.5)).toBeCloseTo(650);
  });
});

describe('cropStyle', () => {
  it('shows the whole image by default', () => {
    expect(cropStyle()).toEqual({ '--left': '0%', '--top': '0%', '--w': '100%', '--h': '100%' });
  });

  it('scales and offsets the image so only the crop is visible', () => {
    expect(cropStyle([25, 0, 50, 100], 'phone-')).toEqual({
      '--phone-left': '-50%',
      '--phone-top': '0%',
      '--phone-w': '200%',
      '--phone-h': '100%',
    });
  });
});

describe('carriedRules', () => {
  it('goes on above and below the named lines at their own distance', () => {
    expect(carriedRules([300, 400, 500], 760)).toEqual([100, 200, 600, 700]);
    // In whatever order they are named.
    expect(carriedRules([500, 300, 400], 760)).toEqual([100, 200, 600, 700]);
  });

  it('keeps the distance the named lines keep on average', () => {
    const more = carriedRules([1123, 1243.43, 1363.43, 1484.43, 1605.43], 2000);
    expect(more.filter((y) => y > 1605.43)).toEqual([1726.04, 1846.65, 1967.25]);
    expect(more.find((y) => y < 1123 && y > 1000)).toBe(1002.39);
    expect(Math.min(...more)).toBeGreaterThan(0);
  });

  it('rules a page that names no lines, or one, at the usual distance', () => {
    const none = carriedRules(undefined, RULED.first + 2.5 * RULED.apart);
    expect(none).toContain(RULED.first);
    expect(none.at(-1)).toBeCloseTo(RULED.first + 2 * RULED.apart);
    expect(none[0]).toBeGreaterThan(0);
    expect(none[0]).toBeLessThan(RULED.apart);
    expect(carriedRules([500], 800)).toEqual([17.6, 138.2, 258.8, 379.4, 620.6, 741.2]);
  });

  it('never rules a page solid', () => {
    expect(carriedRules([100, 100.5], 200).length).toBeLessThan(10);
    expect(carriedRules([], 0)).toEqual([]);
  });
});

describe('the awards under a heading', () => {
  it('go by at one pace, whatever their number', () => {
    const short = marqueeSeconds('The FWA of the month | ');
    const long = marqueeSeconds('The FWA of the month | '.repeat(12));
    expect(long / short).toBeCloseTo(12, 0);
    // About three letters a second, of the two lists that go by in a round.
    expect(marqueeSeconds('x'.repeat(165))).toBe(100);
  });
});
