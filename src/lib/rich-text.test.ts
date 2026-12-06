import { describe, expect, it } from 'vitest';
import { splitEmphasis } from './rich-text';

describe('splitEmphasis', () => {
  it('returns plain text unchanged', () => {
    expect(splitEmphasis('Plain words.')).toEqual([{ text: 'Plain words.', emphasis: false }]);
  });

  it('marks *highlighted* spans', () => {
    expect(splitEmphasis('A story of *friendship and hope*.')).toEqual([
      { text: 'A story of ', emphasis: false },
      { text: 'friendship and hope', emphasis: true },
      { text: '.', emphasis: false },
    ]);
  });

  it('handles several highlights and highlights at the edges', () => {
    expect(splitEmphasis('*One* and *two*')).toEqual([
      { text: 'One', emphasis: true },
      { text: ' and ', emphasis: false },
      { text: 'two', emphasis: true },
    ]);
  });

  it('keeps a lone asterisk and an empty pair literal', () => {
    expect(splitEmphasis('Rated 5* by critics')).toEqual([
      { text: 'Rated 5* by critics', emphasis: false },
    ]);
    expect(splitEmphasis('**')).toEqual([{ text: '**', emphasis: false }]);
  });
});
