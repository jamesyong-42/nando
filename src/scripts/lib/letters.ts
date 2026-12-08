/** A run of text that is not white space, and where it starts in the text it is from. */
export interface Word {
  /** Its characters: whole ones, so an emoji or an accented letter is one. */
  letters: string[];
  /** Where each character starts in the text, in UTF-16 code units, and where the last ends. */
  offsets: number[];
}

/**
 * The words of a text, each with its characters and where they lie in it. For lettering
 * that moves letter by letter (src/scripts/roll.ts): white space between words stays
 * text, so that lines still break there.
 */
export function wordsOf(text: string): Word[] {
  const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const words: Word[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    const letters: string[] = [];
    const offsets = [match.index];
    for (const { segment } of characters.segment(match[0])) {
      letters.push(segment);
      offsets.push((offsets.at(-1) ?? 0) + segment.length);
    }
    words.push({ letters, offsets });
  }
  return words;
}

/** The longest a wave may take to get from the first letter to the last, in ms. */
const WAVE_MOST = 220;
/** The time between one letter and the next, where there is room for it, in ms. */
const WAVE_STEP = 18;

/**
 * The time between two letters of a wave that runs through `count` of them, in ms: long
 * lettering takes no longer than short, so that no link feels slow to answer.
 */
export function waveStep(count: number): number {
  return count > 1 ? Math.min(WAVE_STEP, WAVE_MOST / (count - 1)) : 0;
}
