/**
 * A case study's heading on a phone, in units of its 320-unit canvas: the category, the
 * title in large capitals, the client, the credits and one line of awards, one under the
 * other. It has the first window to itself, and is set smaller where a window is too low
 * for it: how many units it needs is worked out here, from its texts (case-study.css has
 * the same lengths, and reads the sum as `--head-rows`).
 */

/** The title: its type, how wide its lines may be, and how far apart they lie. */
const TITLE = { size: 73, width: 280, leading: 68 } as const;
/** The credits: their type, and how wide a letter of it is on average. */
const CREDITS = { size: 10, width: 280, leading: 19, letter: 0.47 } as const;
/** From the window's top to the title, from the title to the credits, and the room below. */
const ABOVE = 119;
const CLIENT = 52;
const BELOW = 24;
/** The awards line with the room above it and below. */
const AWARDS = 24 + 36 + 30;

/**
 * How wide the title's letters are, in hundredths of its type: Space Grotesk at weight
 * 312, as a browser sets it. A letter that is not here counts as an average one.
 */
const WIDTHS: Readonly<Record<string, number>> = {
  ...{ A: 63, B: 66, C: 64, D: 66, E: 57, F: 54, G: 66, H: 66, I: 24, J: 59, K: 60, L: 55, M: 86 },
  ...{ N: 66, O: 67, P: 60, Q: 67, R: 63, S: 62, T: 59, U: 66, V: 62, W: 87, X: 64, Y: 60, Z: 58 },
  ...{ 0: 64, 1: 41, 2: 61, 3: 60, 4: 62, 5: 60, 6: 61, 7: 57, 8: 63, 9: 61 },
  ...{ ' ': 26, '&': 61, "'": 24, '’': 24, '‘': 24, '.': 24, ',': 24, ':': 24, '!': 24 },
  ...{ '?': 58, '-': 46, '–': 61, '/': 36, '(': 37, ')': 37, '+': 62, '"': 39 },
};
const AVERAGE = 62;

/**
 * How many lines a title takes: a word goes to the next line if it does not fit, and one
 * longer than a line is broken wherever the line is full (`overflow-wrap: anywhere`).
 */
export function titleLines(title: string): number {
  const room = (TITLE.width / TITLE.size) * 100;
  const space = WIDTHS[' '] ?? 0;
  let lines = 1;
  let used = 0;
  for (const word of title.toUpperCase().trim().split(/\s+/)) {
    const letters = Array.from(word, (letter) => WIDTHS[letter] ?? AVERAGE);
    const width = letters.reduce((sum, letter) => sum + letter, 0);
    if (used > 0 && used + space + width > room) {
      lines++;
      used = 0;
    }
    if (used > 0) used += space;
    for (const letter of letters) {
      if (used > 0 && used + letter > room) {
        lines++;
        used = 0;
      }
      used += letter;
    }
  }
  return lines;
}

/** How many of the canvas's units the whole heading needs down the window. */
export function headingRows({
  title,
  credits,
  awards,
}: {
  title: string;
  credits: readonly string[];
  awards?: readonly string[] | undefined;
}): number {
  const perLine = CREDITS.width / (CREDITS.size * CREDITS.letter);
  const lines = credits.reduce(
    (sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)),
    0,
  );
  return (
    ABOVE +
    titleLines(title) * TITLE.leading +
    CLIENT +
    lines * CREDITS.leading +
    (awards ? AWARDS : BELOW)
  );
}
