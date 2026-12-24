import { describe, expect, it } from 'vitest';
import { PAPER } from '../../src/lib/colours.ts';
import { colours as shape } from '../../src/lib/schema.ts';
import { coloursFrom, typedColour, withOwnPhone, withPaper } from './colours.ts';

describe('the background in the sidebar', () => {
  it('is what the file says, and the original where that is no colour', () => {
    expect(coloursFrom({ paper: '#ffffff' })).toEqual({ paper: '#ffffff' });
    expect(coloursFrom({ paper: '#ffffff', phonePaper: '#f0f0f0' })).toEqual({
      paper: '#ffffff',
      phonePaper: '#f0f0f0',
    });
    expect(coloursFrom({ paper: 'white', phonePaper: 3 })).toEqual({
      paper: PAPER.desktop,
      phonePaper: PAPER.phone,
    });
    expect(coloursFrom(null)).toEqual({ paper: PAPER.desktop });
  });

  it('is taken as people type and paste colours', () => {
    for (const text of ['#e6ddcd', 'E6DDCD', ' #E6ddcd '])
      expect(typedColour(text)).toBe('#e6ddcd');
    expect(typedColour('#fa0')).toBe('#ffaa00');
    for (const text of ['', '#', '#e6dd', 'white', '#e6ddcdff']) {
      expect(typedColour(text), text).toBeUndefined();
    }
  });

  it('is one for all until phones are given their own', () => {
    const one = { paper: '#ffffff' };
    expect(withPaper(one, 'desktop', '#f0f0f0')).toEqual({ paper: '#f0f0f0' });
    const own = withOwnPhone(one, true);
    expect(own).toEqual({ paper: '#ffffff', phonePaper: '#ffffff' });
    const two = withPaper(own, 'phone', '#dedede');
    expect(two).toEqual({ paper: '#ffffff', phonePaper: '#dedede' });
    expect(withPaper(two, 'desktop', '#f0f0f0').phonePaper).toBe('#dedede');
    expect(withOwnPhone(two, false)).toEqual(one);
    for (const colours of [one, own, two]) expect(shape.safeParse(colours).success).toBe(true);
  });
});
