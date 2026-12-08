import { describe, expect, it } from 'vitest';
import { waveStep, wordsOf } from './letters';

describe('the words of a text', () => {
  it('are its runs of anything but white space', () => {
    const words = wordsOf('\n  More   Work\n');
    expect(words.map((word) => word.letters.join(''))).toEqual(['More', 'Work']);
  });

  it('know where each letter lies in the text', () => {
    const text = '  All projects';
    for (const word of wordsOf(text)) {
      expect(word.offsets).toHaveLength(word.letters.length + 1);
      word.letters.forEach((letter, index) => {
        expect(text.slice(word.offsets[index], word.offsets[index + 1])).toBe(letter);
      });
    }
  });

  it('keep a character of two code units whole', () => {
    const [word] = wordsOf('a😀b');
    expect(word?.letters).toEqual(['a', '😀', 'b']);
    expect(word?.offsets).toEqual([0, 1, 3, 4]);
  });

  it('are none for white space', () => {
    expect(wordsOf(' \n\t')).toEqual([]);
  });
});

describe('a wave through letters', () => {
  it('goes from one letter to the next at an even step', () => {
    expect(waveStep(8)).toBe(18);
  });

  it('takes no longer through long lettering', () => {
    const count = 40;
    expect(waveStep(count) * (count - 1)).toBeCloseTo(220);
    expect(waveStep(count)).toBeLessThan(18);
  });

  it('has nothing to wait for with one letter', () => {
    expect(waveStep(1)).toBe(0);
    expect(waveStep(0)).toBe(0);
  });
});
