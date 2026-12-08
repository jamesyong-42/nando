import { describe, expect, it } from 'vitest';
import { wordsOf } from './letters';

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
