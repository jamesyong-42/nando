/**
 * Running text, between the page and its JSON: a paragraph is a string in which
 * `*words*` are highlighted (src/lib/rich-text.ts reads it the other way).
 */
export interface Run {
  text: string;
  emphasis: boolean;
}

/** A paragraph's runs as its string. Spaces at a highlight's ends go outside its marks. */
export function toMarkup(runs: readonly Run[]): string {
  const joined: Run[] = [];
  for (const run of runs) {
    // An asterisk in the text would be read as a mark.
    const text = run.text.replaceAll('*', '').replaceAll(' ', ' ');
    const last = joined.at(-1);
    if (last?.emphasis === run.emphasis) last.text += text;
    else if (text) joined.push({ text, emphasis: run.emphasis });
  }
  return joined
    .map(({ text, emphasis }) => {
      if (!emphasis) return text;
      const inner = text.trim();
      if (!inner) return text;
      const lead = text.slice(0, text.length - text.trimStart().length);
      const trail = text.slice(text.trimEnd().length);
      return `${lead}*${inner}*${trail}`;
    })
    .join('');
}

/** Paragraphs as they are kept: no empty ones at the ends, lines without trailing spaces. */
export function tidyParagraphs(paragraphs: readonly string[]): string[] {
  const lines = paragraphs.map((paragraph) =>
    paragraph
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      .join('\n')
      .replace(/^\n+|\n+$/g, ''),
  );
  while (lines.length > 0 && lines[0] === '') lines.shift();
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();
  return lines.filter((line) => line !== '');
}
