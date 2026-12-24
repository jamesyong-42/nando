/** The site's background (src/lib/colours.ts, src/data/colours.json), as the editor's sidebar holds it. */
import { isColour, PAPER, papers, type Colours } from '../../src/lib/colours.ts';
import type { Space } from './document.ts';

/** What the data file holds. What is not a colour there is taken for the original's. */
export function coloursFrom(value: unknown): Colours {
  const held =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const colour = (key: string, original: string) => {
    const said = held[key];
    return typeof said === 'string' && isColour(said) ? said : original;
  };
  const paper = colour('paper', PAPER.desktop);
  return 'phonePaper' in held
    ? { paper, phonePaper: colour('phonePaper', PAPER.phone) }
    : { paper };
}

/**
 * A colour as it was typed or pasted: with or without its #, in capitals, in three digits
 * for six. Nothing while it is not one yet.
 */
export function typedColour(text: string): string | undefined {
  const digits = text.trim().replace(/^#/, '').toLowerCase();
  const six = digits.length === 3 ? digits.replaceAll(/./g, '$&$&') : digits;
  return isColour(`#${six}`) ? `#${six}` : undefined;
}

/** Gives a layout another background. A phone's is its own from then on. */
export function withPaper(colours: Colours, space: Space, paper: string): Colours {
  return space === 'phone' ? { ...colours, phonePaper: paper } : { ...colours, paper };
}

/** Lets phones have a background of their own, starting from the one they show; or not. */
export function withOwnPhone(colours: Colours, own: boolean): Colours {
  return own ? { ...colours, phonePaper: papers(colours).phone } : { paper: colours.paper };
}
