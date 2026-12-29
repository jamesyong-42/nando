import { describe, expect, it } from 'vitest';
import { sources } from './sources';

/**
 * A character that has an emoji form (a play triangle, an arrow to the upper right) is
 * drawn as that emoji by a phone, whatever font the page names for it, unless that font
 * has the character or U+FE0E follows it. The site's own markup, styles and scripts
 * either say U+FE0E or draw the sign. (The texts in the content are the owner's, and not
 * looked at here.)
 */
const SOURCES = ['components', 'layouts', 'pages', 'scripts', 'styles'];
/** In every font the site sets text in. */
const IN_THE_FONTS = '©®™';
/** U+FE0E itself, or as CSS and scripts write it. */
const SAID_TO_BE_TEXT = /^(?:\uFE0E|\\FE0E|\\uFE0E)/i;

/** The characters of a text that a phone would draw as emoji, each with where it is. */
export function emojiIn(text: string): string[] {
  return [...text.matchAll(/\p{Emoji}/gu)]
    .filter(([character]) => !/[0-9#*]/.test(character) && !IN_THE_FONTS.includes(character))
    .filter((match) => !SAID_TO_BE_TEXT.test(text.slice(match.index + match[0].length)))
    .map((match) => {
      const line = text.slice(0, match.index).split('\n').length;
      const code = match[0].codePointAt(0)?.toString(16).toUpperCase() ?? '';
      return `U+${code} on line ${line}`;
    });
}

describe('characters a phone draws as emoji', () => {
  it('are found, and passed where they are said to be text', () => {
    expect(emojiIn('Play ▶ now')).toEqual(['U+25B6 on line 1']);
    expect(emojiIn("a {\n  content: ' ↗';\n}")).toEqual(['U+2197 on line 2']);
    expect(emojiIn("content: ' ↗\\FE0E'; b = '▶\\uFE0E'; c = '▶\uFE0E'")).toEqual([]);
    expect(emojiIn('© 2026, 100% #1 → ← + ×')).toEqual([]);
  });

  it('are not in the site’s own markup, styles and scripts', () => {
    const found = sources(...SOURCES).flatMap(({ path, text }) =>
      emojiIn(text).map((where) => `${path}: ${where}`),
    );
    expect(found).toEqual([]);
  });
});
