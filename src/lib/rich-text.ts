export interface TextSegment {
  text: string;
  emphasis: boolean;
}

/**
 * Splits a paragraph into plain and `*highlighted*` segments. Highlights render in
 * acid-green Georgia italics (see `.project-copy em`). A lone asterisk stays literal.
 */
export function splitEmphasis(paragraph: string): TextSegment[] {
  // With a capturing group, `split` puts the matched highlights at the odd indices.
  return paragraph
    .split(/(\*[^*]+\*)/g)
    .map((part, index) =>
      index % 2 === 1
        ? { text: part.slice(1, -1), emphasis: true }
        : { text: part, emphasis: false },
    )
    .filter((segment) => segment.text !== '');
}
