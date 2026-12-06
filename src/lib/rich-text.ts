export interface TextSegment {
  text: string;
  emphasis: boolean;
}

/**
 * Splits a paragraph into plain and `*highlighted*` segments. Highlights render in
 * acid-green Georgia italics (see `.project-copy em`). A lone asterisk stays literal.
 */
export function splitEmphasis(paragraph: string): TextSegment[] {
  return paragraph
    .split(/(\*[^*]+\*)/g)
    .filter((part) => part !== '')
    .map((part) =>
      part.length > 1 && part.startsWith('*') && part.endsWith('*')
        ? { text: part.slice(1, -1), emphasis: true }
        : { text: part, emphasis: false },
    );
}
